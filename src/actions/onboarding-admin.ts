"use server";

import { and, eq, max } from "drizzle-orm";
import { z } from "zod";

import { assistantInputSchema } from "@/core/onboarding/assistant";
import {
  activationDeliverySchema,
  activationIdentitySchema,
  activationPaymentsSchema,
  activationPrintSchema,
  buildDeliveryRules,
  DEFAULT_FIRST_CATEGORY,
  quickProductSchema,
} from "@/core/onboarding/schemas";
import { MODULE_GUIDES } from "@/core/onboarding/guides";
import {
  completeOnboarding,
  dismissGuide,
  printSettingsForChoice,
  reopenGuide,
  resolveOnboardingState,
  withModule,
  type OnboardingState,
} from "@/core/onboarding/wizard";
import { resolveDineInSettings } from "@/core/store/dine-in-settings";
import { resolveModules, type ModuleKey, type StoreModules } from "@/core/store/modules";
import { getActiveAdminSession } from "@/infra/auth/active-session";
import type { AdminSession } from "@/infra/auth/session";
import { db } from "@/infra/db";
import { categories, products, storeSettings, tenants } from "@/infra/db/schema";
import { loadStoreSettings } from "@/infra/db/store-settings";
import { loadWizard } from "@/infra/onboarding/status";
import { verifyMediaImage } from "@/infra/storage/verify-image";
import { CACHE_TAGS, revalidateStoreCache } from "@/lib/cache/cache-tags";

import { failure, fromZod, success, type ActionResult } from "./result";
import { checkProductImage } from "@/core/admin/avatar";

/* Ativação guiada (somente OWNER). Arquivo próprio: admin.ts já é grande demais para o compilador. */

async function guardOwner<T>(fn: (session: AdminSession) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const session = await getActiveAdminSession();
  if (!session) return failure("Sessão expirada. Faça login novamente.");
  if (session.role !== "OWNER") return failure("Somente o proprietário pode fazer isso.");
  return fn(session);
}

/** Lê o estado gravado, aplica a mudança e grava. Linhas de outro tenant nunca são tocadas. */
async function patchState(tenantId: string, patch: (state: OnboardingState) => OnboardingState): Promise<OnboardingState> {
  await loadStoreSettings(tenantId); // garante o registro único
  const [row] = await db.select({ onboarding: storeSettings.onboarding }).from(storeSettings).where(eq(storeSettings.tenantId, tenantId)).limit(1);
  const next = patch(resolveOnboardingState(row?.onboarding));
  await db.update(storeSettings).set({ onboarding: next }).where(eq(storeSettings.tenantId, tenantId));
  return next;
}

/** Etapa 1: identidade, contato, endereço, pedido mínimo, tempo estimado e horários. */
export async function saveActivationIdentity(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = activationIdentitySchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const data = parsed.data;

    await loadStoreSettings(session.tenantId); // garante o registro único
    await db.batch([
      db
        .update(tenants)
        .set({ name: data.name, phoneWhatsapp: `55${data.phoneWhatsapp}`, primaryColor: data.primaryColor, minOrderCents: data.minOrderCents })
        .where(eq(tenants.id, session.tenantId)),
      db
        .update(storeSettings)
        .set({ estimatedDeliveryMinutes: data.estimatedDeliveryMinutes, openingHours: data.openingHours, address: data.address })
        .where(eq(storeSettings.tenantId, session.tenantId)),
    ]);
    revalidateStoreCache(CACHE_TAGS.storeConfig);
    return success(null);
  });
}

/** Etapa 2: entrega + retirada (com pino confirmado e faixas) ou apenas retirada (sem exigir faixas). */
export async function saveActivationDelivery(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = activationDeliverySchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const data = parsed.data;

    if (data.mode === "PICKUP_ONLY") {
      await patchState(session.tenantId, (s) => ({ ...s, deliveryMode: "PICKUP_ONLY" }));
      revalidateStoreCache(CACHE_TAGS.storeConfig);
      return success(null);
    }

    const settings = await loadStoreSettings(session.tenantId);
    const address = settings?.address?.trim();
    if (!address) return failure("Preencha o endereço da loja na etapa anterior.");
    const built = buildDeliveryRules(data, address);
    if (!built.ok) return failure(built.error);

    await db.update(storeSettings).set({ deliveryRules: built.rules }).where(eq(storeSettings.tenantId, session.tenantId));
    await patchState(session.tenantId, (s) => ({ ...s, deliveryMode: "DELIVERY" }));
    revalidateStoreCache(CACHE_TAGS.storeConfig, CACHE_TAGS.deliveryRules);
    return success(null);
  });
}

/** Etapa 3 (inline): cadastra um produto ativo. Sem categoria na loja, cria a categoria padrão. */
export async function quickAddProduct(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardOwner(async (session) => {
    const parsed = quickProductSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const { name, priceCents, categoryId, imageUrl } = parsed.data;
    if (imageUrl) {
      const foreign = checkProductImage(imageUrl, session.tenantId, process.env.R2_PUBLIC_URL, process.env.MEDIA_EXTRA_HOSTS);
      if (foreign) return failure(foreign);
      const imageCheck = await verifyMediaImage(imageUrl);
      if (!imageCheck.ok) return failure(imageCheck.error);
    }

    let targetCategory: string | null = null;
    if (categoryId) {
      const [own] = await db.select({ id: categories.id }).from(categories).where(and(eq(categories.id, categoryId), eq(categories.tenantId, session.tenantId))).limit(1);
      if (!own) return failure("Categoria inválida.");
      targetCategory = own.id;
    } else {
      const [first] = await db.select({ id: categories.id }).from(categories).where(eq(categories.tenantId, session.tenantId)).orderBy(categories.sortOrder).limit(1);
      if (first) targetCategory = first.id;
      else {
        const [created] = await db.insert(categories).values({ tenantId: session.tenantId, name: DEFAULT_FIRST_CATEGORY, sortOrder: 1 }).returning({ id: categories.id });
        targetCategory = created.id;
      }
    }

    const [last] = await db
      .select({ value: max(products.sortOrder) })
      .from(products)
      .where(and(eq(products.categoryId, targetCategory), eq(products.tenantId, session.tenantId)));
    const [row] = await db
      .insert(products)
      .values({ tenantId: session.tenantId, categoryId: targetCategory, name, priceCents, imageUrl: imageUrl ?? null, isAvailable: true, sortOrder: (last?.value ?? 0) + 1 })
      .returning({ id: products.id });
    revalidateStoreCache(CACHE_TAGS.menu);
    return success({ id: row.id });
  });
}

/** Etapa 4: "começar recebendo na entrega" (dinheiro/maquininha) para não travar por credenciais do ambiente. */
export async function saveActivationPayments(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = activationPaymentsSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    await patchState(session.tenantId, (s) => ({ ...s, paymentOnDelivery: parsed.data.paymentOnDelivery }));
    revalidateStoreCache(CACHE_TAGS.storeConfig);
    return success(null);
  });
}

/** Etapa 5: grava a escolha de impressão E a configuração correspondente (sem precisar salvar outra tela). */
export async function saveActivationPrint(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = activationPrintSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const choice = parsed.data.choice;

    const settings = await loadStoreSettings(session.tenantId);
    await db
      .update(storeSettings)
      .set({ printSettings: printSettingsForChoice(choice, settings?.printSettings) })
      .where(eq(storeSettings.tenantId, session.tenantId));
    await patchState(session.tenantId, (s) => ({ ...s, printChoice: choice }));
    revalidateStoreCache(CACHE_TAGS.storeConfig);
    return success(null);
  });
}

/** Nome da assistente da loja (padrão Malu). */
export async function saveAssistantName(input: unknown): Promise<ActionResult<{ name: string }>> {
  return guardOwner(async (session) => {
    const parsed = assistantInputSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    await loadStoreSettings(session.tenantId);
    const [row] = await db.select({ assistant: storeSettings.assistant }).from(storeSettings).where(eq(storeSettings.tenantId, session.tenantId)).limit(1);
    await db
      .update(storeSettings)
      .set({ assistant: { ...(row?.assistant ?? {}), name: parsed.data.name } })
      .where(eq(storeSettings.tenantId, session.tenantId));
    revalidateStoreCache(CACHE_TAGS.storeConfig);
    return success({ name: parsed.data.name });
  });
}

/** Conclui a ativação. O servidor confere as 5 etapas de novo: o navegador não decide se a loja está pronta. */
export async function completeActivation(): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const { progress } = await loadWizard(session.tenantId);
    if (!progress.canComplete) {
      const pending = progress.steps.filter((s) => !s.done).map((s) => s.title);
      return failure(`Ainda faltam etapas: ${pending.join(", ")}.`);
    }
    await patchState(session.tenantId, (s) => completeOnboarding(s, new Date()));
    revalidateStoreCache(CACHE_TAGS.storeConfig);
    return success(null);
  });
}

const moduleToggleSchema = z.object({ key: z.enum(["dineIn", "marketing", "erpFinance"]), on: z.boolean() });

/** Liga/desliga UM módulo em 1 clique (celebração). Religar mostra de novo o guia do módulo. */
export async function setModuleActive(input: unknown): Promise<ActionResult<StoreModules>> {
  return guardOwner(async (session) => {
    const parsed = moduleToggleSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const key: ModuleKey = parsed.data.key;

    await loadStoreSettings(session.tenantId);
    const [row] = await db
      .select({ modules: storeSettings.modules, dineIn: storeSettings.dineInSettings, onboarding: storeSettings.onboarding })
      .from(storeSettings)
      .where(eq(storeSettings.tenantId, session.tenantId))
      .limit(1);
    if (!row) return failure("Configurações da loja não encontradas.");

    const dineInSettings = resolveDineInSettings(row.dineIn);
    const next = withModule(resolveModules(row.modules, dineInSettings.enabled), key, parsed.data.on);
    const state = parsed.data.on ? reopenGuide(resolveOnboardingState(row.onboarding), MODULE_GUIDES[key].id) : resolveOnboardingState(row.onboarding);
    await db
      .update(storeSettings)
      .set({
        modules: { marketing: next.marketing, erpFinance: next.erpFinance },
        dineInSettings: { ...dineInSettings, enabled: next.dineIn },
        onboarding: state,
      })
      .where(eq(storeSettings.tenantId, session.tenantId));
    revalidateStoreCache(CACHE_TAGS.storeConfig);
    return success(next);
  });
}

const dismissSchema = z.object({ guide: z.enum(["dineIn", "marketing", "erpFinance"]) });

/** "Entendi, ocultar guia". */
export async function dismissModuleGuide(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = dismissSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    await patchState(session.tenantId, (s) => dismissGuide(s, parsed.data.guide));
    revalidateStoreCache(CACHE_TAGS.storeConfig);
    return success(null);
  });
}
