/**
 * Mensagens do login do painel. Regra pura: decide o texto mostrado ao usuário e para onde vai o foco, sem apagar nada
 * do que ele digitou.
 */
export const INVALID_CREDENTIALS_TEXT = "E-mail ou senha incorretos. Confira os dados e tente novamente.";
export const NETWORK_ERROR_TEXT = "Não foi possível entrar agora. Verifique sua conexão e tente novamente.";

export type LoginFeedback = {
  text: string;
  /** Campo que recebe o foco: a senha, para corrigir em 1 segundo sem redigitar o e-mail. */
  focus: "password" | "email" | null;
};

/** Traduz o erro do servidor. Credencial errada vira a mensagem clara; bloqueio/limite mantém o texto do servidor. */
export function loginFeedback(serverError: string | null | undefined): LoginFeedback {
  const message = (serverError ?? "").trim();
  if (!message || /inv[aá]lid|incorret|credencia|n[aã]o encontrad/i.test(message)) {
    return { text: INVALID_CREDENTIALS_TEXT, focus: "password" };
  }
  // "Muitas tentativas", "Acesso desativado"...: o servidor sabe o motivo e o tempo de espera.
  return { text: message, focus: null };
}

/** O badge da loja só aparece quando o endereço identifica uma loja; no painel único (app.) o login é unificado. */
export function shouldShowStoreBadge(storeName: string | null | undefined): storeName is string {
  return typeof storeName === "string" && storeName.trim().length > 0;
}

/** Inicial da loja para o badge. */
export function storeInitial(storeName: string): string {
  return (Array.from(storeName.trim())[0] ?? "?").toLocaleUpperCase("pt-BR");
}
