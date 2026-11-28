import { z } from "zod";

/**
 * Conexão da conta Asaas de cada loja. Regras puras (sem banco nem rede): validação da chave, URLs fixas por
 * ambiente (a URL da API NUNCA vem digitada, para não virar SSRF), endereço do webhook e leitura do estado.
 */
export type AsaasEnvironment = "SANDBOX" | "PRODUCTION";

export const ASAAS_API_URL: Record<AsaasEnvironment, string> = {
  SANDBOX: "https://api-sandbox.asaas.com/v3",
  PRODUCTION: "https://api.asaas.com/v3",
};

export const ASAAS_ENVIRONMENT_LABEL: Record<AsaasEnvironment, string> = {
  SANDBOX: "Testes (sandbox)",
  PRODUCTION: "Valendo (produção)",
};

/** Eventos que o sistema trata (`api/webhooks/asaas`). Mudou lá? Mude aqui. */
export const ASAAS_WEBHOOK_EVENTS: readonly string[] = [
  "PAYMENT_RECEIVED",
  "PAYMENT_CONFIRMED",
  "PAYMENT_APPROVED_BY_RISK_ANALYSIS",
  "PAYMENT_AWAITING_RISK_ANALYSIS",
  "PAYMENT_REPROVED_BY_RISK_ANALYSIS",
  "PAYMENT_CREDIT_CARD_CAPTURE_REFUSED",
  "PAYMENT_OVERDUE",
  "PAYMENT_REFUNDED",
  "PAYMENT_PARTIALLY_REFUNDED",
  "PAYMENT_CHARGEBACK_REQUESTED",
  "PAYMENT_CHARGEBACK_DISPUTE",
];

/** A chave do Asaas é um texto longo sem espaços (começa com "$aact_"). Aceita colada com aspas ou espaços nas pontas. */
export function normalizeApiKey(raw: string): string {
  return raw.trim().replace(/^["']+|["']+$/g, "").trim();
}

export const connectInputSchema = z.object({
  environment: z.enum(["SANDBOX", "PRODUCTION"]),
  apiKey: z
    .string()
    .transform(normalizeApiKey)
    .refine((v) => v.length >= 30 && v.length <= 400, "A chave parece incompleta. Copie ela inteira do Asaas.")
    .refine((v) => !/\s/.test(v), "A chave não pode ter espaços."),
  /** E-mail que o Asaas avisa se o nosso endereço de notificação falhar (campo exigido por ele). */
  alertEmail: z.string().trim().toLowerCase().email("Informe um e-mail válido para os avisos do Asaas."),
});

export type ConnectInput = z.input<typeof connectInputSchema>;

export function last4(key: string): string {
  return key.slice(-4);
}

/** "••••AbCd": o que o painel mostra da chave depois de salva (a chave inteira nunca volta ao navegador). */
export function maskKey(last4Value: string): string {
  return last4Value ? `••••••••${last4Value}` : "••••••••";
}

/** Endereço público do webhook desta loja. `appUrl` sem barra no fim. */
export function webhookUrl(appUrl: string, webhookKey: string): string {
  return `${appUrl.replace(/\/+$/, "")}/api/webhooks/asaas/${webhookKey}`;
}

/** O Asaas só entrega webhook em endereço público https: avisa antes de tentar registrar em localhost. */
export function isPublicHttpsUrl(url: string): boolean {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return false;
    const host = u.hostname;
    return !(host === "localhost" || host.endsWith(".local") || /^(127\.|10\.|192\.168\.)/.test(host));
  } catch {
    return false;
  }
}

export type WebhookStatus = "PENDING" | "REGISTERED" | "MANUAL" | "FAILED";

export type ConnectionView = {
  connected: boolean;
  /** Pronto para receber pagamento: conta verificada E webhook registrado (pelo sistema ou à mão). */
  ready: boolean;
  environment: AsaasEnvironment | null;
  webhookStatus: WebhookStatus | null;
  /** O que o dono precisa fazer agora; null = nada. */
  nextAction: "CONNECT" | "REGISTER_WEBHOOK" | null;
};

/** Estado exibido ao dono a partir da linha salva (ou ausência dela). */
export function describeConnection(row: { environment: string; webhookStatus: string; verifiedAt: Date | string | null } | null): ConnectionView {
  if (!row) return { connected: false, ready: false, environment: null, webhookStatus: null, nextAction: "CONNECT" };
  const environment: AsaasEnvironment = row.environment === "SANDBOX" ? "SANDBOX" : "PRODUCTION";
  const webhookStatus: WebhookStatus = (["PENDING", "REGISTERED", "MANUAL", "FAILED"] as const).find((s) => s === row.webhookStatus) ?? "PENDING";
  const webhookOk = webhookStatus === "REGISTERED" || webhookStatus === "MANUAL";
  const verified = Boolean(row.verifiedAt);
  return {
    connected: verified,
    ready: verified && webhookOk,
    environment,
    webhookStatus,
    nextAction: !verified ? "CONNECT" : webhookOk ? null : "REGISTER_WEBHOOK",
  };
}

/**
 * De onde vêm as credenciais de uma loja: a conta própria (se conectou) ou, só para a loja original do operador,
 * a conta do ambiente (`ASAAS_API_KEY`). Outra loja sem conta própria NUNCA usa a conta do operador.
 */
export type CredentialSource = "TENANT" | "PLATFORM_ENV" | "NONE";

export function credentialSource(input: { hasTenantCredentials: boolean; envConfigured: boolean; isPlatformTenant: boolean }): CredentialSource {
  if (input.hasTenantCredentials) return "TENANT";
  if (input.envConfigured && input.isPlatformTenant) return "PLATFORM_ENV";
  return "NONE";
}
