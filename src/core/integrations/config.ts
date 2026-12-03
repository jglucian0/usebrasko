/**
 * Integrações de cada loja (PDV Saipos, Meta Pixel/API de Conversões e Google Analytics). Regra PURA. O link de
 * avaliação no Google NÃO fica aqui: vem da página de links da loja (`findReviewUrl`).
 *
 * A loja usa SOMENTE o que ela mesma cadastrou. As variáveis do ambiente são as contas da loja padrão (a Passaporte) e
 * nunca valem para outra loja: sem cadastro, a integração fica desligada.
 */
import { z } from "zod";

export type SaiposCredentials = { partnerId: string; secret: string; storeId: string };

/** O que está gravado da loja, já decifrado (campos ausentes = não conectado). */
export type StoredIntegrations = {
  saiposPartnerId?: string | null;
  saiposSecret?: string | null;
  saiposStoreId?: string | null;
  metaPixelId?: string | null;
  metaCapiToken?: string | null;
  gaMeasurementId?: string | null;
};

export type EnvIntegrations = Record<string, string | undefined>;

export type StoreIntegrations = {
  saipos: (SaiposCredentials & { source: "STORE" | "ENV" }) | null;
  metaPixelId: string | null;
  /** Só acompanha o pixel da mesma origem: o token de uma conta nunca envia para o pixel de outra. */
  metaCapiToken: string | null;
  gaMeasurementId: string | null;
};

const clean = (value: string | null | undefined) => value?.trim() || null;

export function resolveIntegrations(input: {
  stored: StoredIntegrations | null;
  /** Loja padrão da implantação: a dona das variáveis do ambiente. */
  isDefaultStore: boolean;
  env: EnvIntegrations;
}): StoreIntegrations {
  const stored = input.stored ?? {};
  const env = input.isDefaultStore ? input.env : {};

  const own = { partnerId: clean(stored.saiposPartnerId), secret: clean(stored.saiposSecret), storeId: clean(stored.saiposStoreId) };
  const fromEnv = { partnerId: clean(env.SAIPOS_PARTNER_ID), secret: clean(env.SAIPOS_SECRET), storeId: clean(env.SAIPOS_STORE_ID) };
  const complete = (c: typeof own): c is SaiposCredentials => !!(c.partnerId && c.secret && c.storeId);
  const saipos = complete(own) ? { ...own, source: "STORE" as const } : complete(fromEnv) ? { ...fromEnv, source: "ENV" as const } : null;

  const ownPixel = clean(stored.metaPixelId);
  const metaPixelId = ownPixel ?? clean(env.NEXT_PUBLIC_META_PIXEL_ID);
  const metaCapiToken = ownPixel ? clean(stored.metaCapiToken) : metaPixelId ? clean(env.META_CAPI_TOKEN) : null;

  return {
    saipos,
    metaPixelId,
    metaCapiToken,
    gaMeasurementId: clean(stored.gaMeasurementId) ?? clean(env.NEXT_PUBLIC_GA_ID),
  };
}

/* ------------------------------------------------------------------ */
/* Entrada do painel                                                   */
/* ------------------------------------------------------------------ */

const optional = (schema: z.ZodType<string, z.ZodTypeDef, string>) => z.union([z.literal(""), schema]).transform((v) => v || null);

export const saiposInputSchema = z.object({
  partnerId: z.string().trim().min(2, "Informe o ID do parceiro.").max(100),
  secret: z.string().trim().min(4, "Informe o segredo.").max(200),
  storeId: z.string().trim().min(1, "Informe o código da loja no Saipos.").max(60),
});

export const marketingInputSchema = z.object({
  metaPixelId: optional(z.string().trim().regex(/^\d{5,20}$/, "O ID do pixel tem só números.")),
  /** Vazio = manter o token já salvo (ele nunca volta ao navegador). */
  metaCapiToken: optional(z.string().trim().min(20, "Token curto demais.").max(600).regex(/^\S+$/, "O token não tem espaços.")),
  gaMeasurementId: optional(z.string().trim().toUpperCase().regex(/^G-[A-Z0-9]{4,20}$/, "Use o formato G-XXXXXXXXXX.")),
});

export type MarketingInput = z.output<typeof marketingInputSchema>;
