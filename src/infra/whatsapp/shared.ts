import { eq } from "drizzle-orm";

import { normalizeBrPhone, phoneVariants, toLocalPhone } from "@/infra/auth/otp";
import { db } from "@/infra/db";
import { tenants } from "@/infra/db/schema";

import { getWhatsAppChannelScope } from "./channel-scope";
import { getTenantScope } from "./tenant-scope";
import { signWhatsAppToken } from "./session-token";
import { defaultTenantSlug, isDefaultTenantSlug } from "@/core/tenant/default-tenant";
import { isPassportBrand } from "@/core/themes/passport-travel/identity";
import { parseHostConfig } from "@/core/tenant/host";
import { flagshipBaseUrl } from "@/core/whatsapp/channel";

/** Contexto de uma execução do agente. O telefone vem da conversa, nunca do modelo. */
export type ToolContext = {
  /** E-164 só com dígitos (chave de whatsapp_sessions). */
  phone: string;
  /** Envios que só podem sair DEPOIS da resposta de texto do modelo (ex.: código Pix). */
  afterReply: Array<() => Promise<unknown>>;
  /**
   * Botão de link (Cardápio Rápido / checkout). A resposta do modelo vira o corpo DESTE botão:
   * nunca sai uma mensagem de texto separada antes dele.
   */
  cta: CtaButton | null;
  /** O bot escalou para um humano neste turno: NADA é enviado ao cliente (ele fica em silêncio até o fim do dia). */
  silent?: boolean;
};

export type CtaButton = {
  buttonText: string;
  url: string;
  /** Corpo do botão escrito pela IA (já sem URL/Markdown). Quando presente, é a ÚNICA mensagem do turno. */
  bodyText?: string;
  /** Repete o link https:// completo no corpo (quem prefere abrir no navegador). */
  appendUrlToBody?: boolean;
  /** Botão armado a pedido da IA (cardápio ou avaliação): o corpo é o texto dela e passa pela revisão. */
  kind?: "MENU" | "REVIEW";
  /** Corpo usado se o texto da IA não puder sair (vazio, valor inventado, quebra de persona). */
  fallbackText?: string;
};

/** URL pública sempre absoluta, com https:// e sem barra final (nunca relativa nem "undefined"). */
export function appUrl(): string {
  /* Sem escopo vale a loja padrão; o endereço do ambiente só entra se servir cardápio (nunca o do painel). */
  let base = (
    getWhatsAppChannelScope()?.baseUrl ||
    getTenantScope()?.baseUrl ||
    flagshipBaseUrl({ envUrl: process.env.NEXT_PUBLIC_APP_URL, host: null, config: parseHostConfig(process.env) })
  ).trim().replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(base)) base = `https://${base}`;
  return base;
}

/** Validade do link de pagamento enviado pelo WhatsApp. */
export const ORDER_PAYMENT_TOKEN_MINUTES = 120;

/**
 * Página de pagamento do pedido (cartão), sempre absoluta e com token assinado (ORDER_PAYMENT, 2 h):
 * abre em aba anônima e no WebView do WhatsApp sem login. Ex.: https://.../pedido/{id}/pagamento?token=...
 */
export function checkoutUrl(orderId: string, phone: string): string {
  const token = signWhatsAppToken({ orderId, phone, purpose: "ORDER_PAYMENT" }, ORDER_PAYMENT_TOKEN_MINUTES);
  return `${appUrl()}/pedido/${encodeURIComponent(orderId)}/pagamento?token=${encodeURIComponent(token)}`;
}

/**
 * Loja da operação: a do número de WhatsApp que recebeu a mensagem (escopo aberto pelo webhook), a do link assinado nas
 * páginas web (`tenant-scope.ts`) ou, sem escopo, a loja
 * padrão (o webhook/cron não têm host de requisição).
 */
export async function getTenantId(): Promise<string | null> {
  const scoped = getWhatsAppChannelScope()?.tenantId ?? getTenantScope()?.tenantId;
  if (scoped) return scoped;
  const [row] = await db.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, defaultTenantSlug())).limit(1);
  return row?.id ?? null;
}

/** A loja desta operação é a de marca própria? Só ela tem o link de avaliação e os textos fixos de sempre. */
export async function isFlagshipTenant(): Promise<boolean> {
  const id = await getTenantId();
  if (!id) return false;
  const [row] = await db.select({ slug: tenants.slug }).from(tenants).where(eq(tenants.id, id)).limit(1);
  return isPassportBrand(row?.slug);
}

/** Formatos possíveis de `customers.phone` (DDD+número, com e sem o 9º dígito) para um telefone E-164. */
export function customerPhoneVariants(phone: string): string[] {
  const intl = normalizeBrPhone(phone);
  return intl ? phoneVariants(toLocalPhone(intl)) : [];
}

/** Telefone no formato guardado em `customers.phone`. */
export function toCustomerPhone(phone: string): string | null {
  const intl = normalizeBrPhone(phone);
  return intl ? toLocalPhone(intl) : null;
}
