/**
 * Número da PLATAFORMA (Brasko): recebe o código de acesso (OTP) de todos os clientes e as notinhas de compra dos donos
 * das lojas. Quem não é dono cadastrado nunca é atendido ali: recebe um aviso de que o número não recebe pedidos.
 * Regra PURA (sem banco nem Next).
 */

/**
 * A mensagem chegou no número da plataforma? `PLATFORM_WHATSAPP_PHONE_NUMBER_ID` definido manda: o número é SÓ da
 * plataforma (OTP e notinha do dono), mesmo que `WHATSAPP_PHONE_NUMBER_ID` repita o mesmo valor (reserva das variáveis).
 * A única exceção é um número que uma loja conectou como canal próprio: esse segue o fluxo da loja.
 */
export function isPlatformNumber(
  phoneNumberId: string | undefined,
  platformNumberId: string | undefined,
  channelIds: ReadonlySet<string>,
): boolean {
  if (!phoneNumberId || !platformNumberId || phoneNumberId !== platformNumberId) return false;
  return !channelIds.has(phoneNumberId);
}

export const PLATFORM_NOT_ORDERS_TEXT =
  "Olá! Este número é só da Brasko para códigos de acesso e envio de notinhas de compra pelos donos das lojas. Ele não recebe pedidos nem atende clientes.\n\nPara pedir, use o cardápio ou o WhatsApp da própria loja. 🙂";

export const PLATFORM_AMBIGUOUS_OWNER_TEXT =
  "Seu número está cadastrado como dono em mais de uma loja, então não sei em qual lançar esta compra. Fale com o suporte da Brasko para ajustar o cadastro.";

export type PlatformAction =
  | { kind: "RECEIPT_PHOTO"; tenantId: string }
  | { kind: "RECEIPT_TEXT"; tenantId: string }
  /** Dono, mas áudio/figurinha/botão: não é compra; ninguém responde (igual ao fluxo da loja). */
  | { kind: "IGNORE" }
  | { kind: "REPLY_NOT_ORDERS" }
  | { kind: "REPLY_AMBIGUOUS_OWNER" };

/** O que fazer com uma mensagem no número da plataforma, dado em quais lojas o remetente é o dono cadastrado. */
export function classifyPlatformMessage(
  message: { mediaType: string; mediaId?: string },
  ownerTenantIds: readonly string[],
): PlatformAction {
  if (ownerTenantIds.length === 0) return { kind: "REPLY_NOT_ORDERS" };
  if (ownerTenantIds.length > 1) return { kind: "REPLY_AMBIGUOUS_OWNER" };
  const tenantId = ownerTenantIds[0];
  if (message.mediaType === "image" && message.mediaId) return { kind: "RECEIPT_PHOTO", tenantId };
  if (message.mediaType === "text") return { kind: "RECEIPT_TEXT", tenantId };
  return { kind: "IGNORE" };
}
