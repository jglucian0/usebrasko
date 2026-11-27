"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";

import { resolveDineInSettings } from "@/core/store/dine-in-settings";
import { resolveModules, type StoreModules } from "@/core/store/modules";
import { getActiveAdminSession } from "@/infra/auth/active-session";
import { db } from "@/infra/db";
import { storeSettings } from "@/infra/db/schema";
import { CACHE_TAGS, revalidateStoreCache } from "@/lib/cache/cache-tags";

import { failure, fromZod, success, type ActionResult } from "./result";

/* Módulos & Recursos (somente OWNER). Arquivo próprio: admin.ts já é grande demais para o compilador. */

const modulesInputSchema = z.object({ dineIn: z.boolean(), marketing: z.boolean(), erpFinance: z.boolean() });

/** Estado atual dos módulos (lido direto do banco: a tela de config é aberta de vez em quando). */
export async function getModulesState(): Promise<StoreModules | null> {
  const session = await getActiveAdminSession();
  if (!session || session.role !== "OWNER") return null;
  const [row] = await db
    .select({ modules: storeSettings.modules, dineIn: storeSettings.dineInSettings })
    .from(storeSettings)
    .where(eq(storeSettings.tenantId, session.tenantId))
    .limit(1);
  return resolveModules(row?.modules, resolveDineInSettings(row?.dineIn).enabled);
}

/** Liga/desliga os módulos. O salão grava no mesmo `dine_in_settings.enabled` da tela Salão & Mesas (fonte única). */
export async function saveModulesAction(input: unknown): Promise<ActionResult<StoreModules>> {
  const session = await getActiveAdminSession();
  if (!session) return failure("Sessão expirada. Faça login novamente.");
  if (session.role !== "OWNER") return failure("Somente o proprietário pode fazer isso.");
  const parsed = modulesInputSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);

  const [row] = await db
    .select({ dineIn: storeSettings.dineInSettings })
    .from(storeSettings)
    .where(eq(storeSettings.tenantId, session.tenantId))
    .limit(1);
  if (!row) return failure("Configurações da loja não encontradas.");

  const { dineIn, marketing, erpFinance } = parsed.data;
  await db
    .update(storeSettings)
    .set({ modules: { marketing, erpFinance }, dineInSettings: { ...resolveDineInSettings(row.dineIn), enabled: dineIn } })
    .where(eq(storeSettings.tenantId, session.tenantId));
  // Menu lateral e polling do garçom leem do cache.
  revalidateStoreCache(CACHE_TAGS.storeConfig);
  return success({ dineIn, marketing, erpFinance });
}
