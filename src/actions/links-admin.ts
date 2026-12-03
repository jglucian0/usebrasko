"use server";

import { eq } from "drizzle-orm";

import { checkStoreLogo } from "@/core/admin/store-logo";
import { buildStoreBrand } from "@/core/brand/store-brand";
import { parseLinksPageInput, resolveLinksPage, storeLinksPage, type LinksPage } from "@/core/store/links-page";
import { getActiveAdminSession } from "@/infra/auth/active-session";
import { db } from "@/infra/db";
import { storeSettings } from "@/infra/db/schema";
import { verifyMediaImage } from "@/infra/storage/verify-image";
import { CACHE_TAGS, revalidateStoreCache } from "@/lib/cache/cache-tags";
import { getCachedStoreConfig } from "@/lib/cache/store-cache";

import { failure, success, type ActionResult } from "./result";
import { isPassportBrand } from "@/core/themes/passport-travel/identity";

/* Página de links (/links) editável pelo dono. Arquivo próprio: admin.ts já é grande demais para o compilador. */

export type LinksPageState = {
  /** O que o dono salvou; nulo = ainda usa os links automáticos. */
  saved: LinksPage | null;
  /** Ponto de partida do editor enquanto nada foi salvo (é o que a página mostra hoje). */
  defaults: LinksPage;
  /** Logo do cardápio, usado enquanto não há foto própria da página. */
  logoUrl: string | null;
};

export async function getLinksPageState(): Promise<LinksPageState | null> {
  const session = await getActiveAdminSession();
  if (!session || session.role !== "OWNER") return null;
  const config = await getCachedStoreConfig(session.tenantId);
  if (!config) return null;
  const [row] = await db.select({ linksPage: storeSettings.linksPage }).from(storeSettings).where(eq(storeSettings.tenantId, session.tenantId)).limit(1);
  const brand = buildStoreBrand({ name: config.tenant.name, slug: config.tenant.slug, address: config.settings.address, instagramHandle: config.tenant.instagramHandle, flagship: isPassportBrand(config.tenant.slug), hasPhysicalAddress: config.settings.hasPhysicalAddress });
  return {
    saved: resolveLinksPage(row?.linksPage),
    defaults: storeLinksPage(null, { flagship: brand.flagship, phone: config.tenant.phoneWhatsapp, address: brand.address, instagramUrl: brand.instagramUrl }),
    logoUrl: config.tenant.logoUrl,
  };
}

/** Salva a lista de links e a foto da página (só o proprietário). */
export async function saveLinksPageAction(input: unknown): Promise<ActionResult<LinksPage>> {
  const session = await getActiveAdminSession();
  if (!session) return failure("Sessão expirada. Faça login novamente.");
  if (session.role !== "OWNER") return failure("Somente o proprietário pode fazer isso.");

  const config = await getCachedStoreConfig(session.tenantId);
  /* A foto do ponto de partida (se houver) também pode ser mantida ao salvar pela primeira vez. */
  const preset = storeLinksPage(null, { flagship: isPassportBrand(config?.tenant.slug), phone: null, address: null, instagramUrl: null });

  const parsed = parseLinksPageInput(input);
  if (!parsed.ok) return failure(parsed.error);

  const [row] = await db.select({ linksPage: storeSettings.linksPage }).from(storeSettings).where(eq(storeSettings.tenantId, session.tenantId)).limit(1);
  if (!row) return failure("Configurações da loja não encontradas.");

  /* A foto só pode ser uma imagem enviada pelo painel para ESTA loja (ou a que já estava salva). */
  const currentAvatar = resolveLinksPage(row.linksPage)?.avatarUrl ?? preset.avatarUrl;
  const problem = checkStoreLogo({
    next: parsed.data.avatarUrl,
    current: currentAvatar,
    tenantId: session.tenantId,
    publicBase: process.env.R2_PUBLIC_URL,
    extraHosts: process.env.MEDIA_EXTRA_HOSTS,
  });
  if (problem) return failure(problem.replace("Logo inválido", "Foto inválida"));
  if (parsed.data.avatarUrl && parsed.data.avatarUrl !== currentAvatar) {
    const imageCheck = await verifyMediaImage(parsed.data.avatarUrl);
    if (!imageCheck.ok) return failure(imageCheck.error);
  }

  await db.update(storeSettings).set({ linksPage: parsed.data }).where(eq(storeSettings.tenantId, session.tenantId));
  revalidateStoreCache(CACHE_TAGS.storeConfig);
  return success(parsed.data);
}
