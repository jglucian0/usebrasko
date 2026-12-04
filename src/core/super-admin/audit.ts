/** Ações do operador que ficam registradas, e como aparecem na tela. */
export const OPERATOR_ACTIONS = {
  LOGIN: "Entrou",
  LOGIN_FAILED: "Tentativa de entrada recusada",
  TOTP_ENABLED: "Ligou o autenticador",
  TENANT_CREATED: "Criou loja",
  TENANT_UPDATED: "Editou loja",
  OWNER_PASSWORD_RESET: "Redefiniu a senha do dono",
  TENANT_SUSPENDED: "Suspendeu loja",
  TENANT_REACTIVATED: "Reativou loja",
  TENANT_DELETED: "Excluiu loja",
  WHATSAPP_CONNECTED: "Conectou WhatsApp",
  WHATSAPP_DISCONNECTED: "Desconectou WhatsApp",
  MARKETING_TEST: "Disparou mensagem de teste",
  SIMULATOR_CHAT: "Usou o simulador de conversa",
} as const;

export type OperatorAction = keyof typeof OPERATOR_ACTIONS;

/** Nunca guarda segredo: chaves que parecem senha, token ou chave saem antes de gravar. */
const SECRET_KEY = /pass|senha|token|secret|segredo|key|chave|code|codigo/i;

export function safeAuditDetails(details: Record<string, unknown> | undefined): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(details ?? {})) {
    if (SECRET_KEY.test(key)) continue;
    if (typeof value === "string" && value) out[key] = value.slice(0, 200);
    else if (typeof value === "number" || typeof value === "boolean") out[key] = value;
  }
  return out;
}
