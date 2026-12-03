/** Formas de pagamento oferecidas no checkout, conforme a loja consiga ou não cobrar online. Puro. */

export const ONLINE_UNAVAILABLE_MESSAGE = "Esta loja ainda não aceita pagamento online. Escolha pagar na entrega ou na retirada.";

export function isOnlinePaymentMethod(method: string | null | undefined): boolean {
  return method === "PIX" || method === "CREDIT_CARD";
}

/** Opção que já vem marcada. Sem cobrança online, nunca um Pix. */
export function defaultPayChoice(onlineAvailable: boolean): "PIX" | "ONSITE_CREDIT" {
  return onlineAvailable ? "PIX" : "ONSITE_CREDIT";
}
