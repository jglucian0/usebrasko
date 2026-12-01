"use server";

import { eq } from "drizzle-orm";

import { checkStoreLogo } from "@/core/admin/store-logo";
import { buildStoreBrand } from "@/core/brand/store-brand";
import { defaultLinks, parseLinksPageInput, resolveLinksPage, type LinksPage } from "@/core/store/links-page";
import { getActiveAdminSession } from "@/infra/auth/active-session";
import { db } from "@/infra/db";
import { storeSettings } from "@/infra/db/schema";
import { verifyMediaImage } from "@/infra/storage/verify-image";
import { CACHE_TAGS, revalidateStoreCache } from "@/lib/cache/cache-tags";
import { getCachedStoreConfig } from "@/lib/cache/store-cache";

import { failure, success, type ActionResult } from "./result";

/* Página de links (/links) editável pelo dono. Arquivo próprio: admin.ts já é grande demais para o compilador. */

export type LinksPageState = {
  /** O que o dono salvou; nulo = ainda usa os links automáticos. */
  saved: LinksPage | null;
  /** Links automáticos da loja: ponto de partida do editor. */
  defaults: LinksPage["links"];
  /** Logo do cardápio, usado enquanto não há foto própria da página. */
  logoUrl: string | null;
  /** A loja de marca própria mantém a página fixa dela: o editor não é oferecido. */
  flagship: boolean;
};

export async function getLinksPageState(): Promise<LinksPageState | null> {
  const session = await getActiveAdminSession();
  if (!session || session.role !== "OWNER") return null;
  const config = await getCachedStoreConfig(session.tenantId);
  if (!config) return null;
  const [row] = await db.select({ linksPage: storeSettings.linksPage }).from(storeSettings).where(eq(storeSettings.tenantId, session.tenantId)).limit(1);
  const defaultSlug = process.env.DEFAULT_TENANT_SLUG ?? "passaporteburguer";
  const brand = buildStoreBrand({ name: config.tenant.name, slug: config.tenant.slug, address: config.settings.address, instagramHandle: config.tenant.instagramHandle, flagship: config.tenant.slug === defaultSlug });
  return {
    saved: resolveLinksPage(row?.linksPage),
    defaults: defaultLinks({ phone: config.tenant.phoneWhatsapp, address: brand.address, mapsQuery: brand.mapsQuery, instagramUrl: brand.instagramUrl }),
    logoUrl: config.tenant.logoUrl,
    flagship: brand.flagship,
  };
}

/** Salva a lista de links e a foto da página (só o proprietário). */
export async function saveLinksPageAction(input: unknown): Promise<ActionResult<LinksPage>> {
  const session = await getActiveAdminSession();
  if (!session) return failure("Sessão expirada. Faça login novamente.");
  if (session.role !== "OWNER") return failure("Somente o proprietário pode fazer isso.");

  const parsed = parseLinksPageInput(input);
  if (!parsed.ok) return failure(parsed.error);

  const [row] = await db.select({ linksPage: storeSettings.linksPage }).from(storeSettings).where(eq(storeSettings.tenantId, session.tenantId)).limit(1);
  if (!row) return failure("Configurações da loja não encontradas.");

  /* A foto só pode ser uma imagem enviada pelo painel para ESTA loja (ou a que já estava salva). */
  const problem = checkStoreLogo({
    next: parsed.data.avatarUrl,
    current: resolveLinksPage(row.linksPage)?.avatarUrl,
    tenantId: session.tenantId,
    publicBase: process.env.R2_PUBLIC_URL,
    extraHosts: process.env.MEDIA_EXTRA_HOSTS,
  });
  if (problem) return failure(problem.replace("Logo inválido", "Foto inválida"));
  if (parsed.data.avatarUrl && parsed.data.avatarUrl !== resolveLinksPage(row.linksPage)?.avatarUrl) {
    const imageCheck = await verifyMediaImage(parsed.data.avatarUrl);
    if (!imageCheck.ok) return failure(imageCheck.error);
  }

  await db.update(storeSettings).set({ linksPage: parsed.data }).where(eq(storeSettings.tenantId, session.tenantId));
  revalidateStoreCache(CACHE_TAGS.storeConfig);
  return success(parsed.data);
}
