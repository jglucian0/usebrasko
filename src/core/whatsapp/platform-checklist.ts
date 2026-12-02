/**
 * Checklist do WhatsApp da plataforma (tela do operador). Regra PURA: recebe só "está definida?" de cada variável
 * (nunca o valor) e devolve o que está pronto e o que falta, com o passo para resolver.
 */

export type ChecklistInput = {
  /** Nome da variável → tem valor? */
  has: Record<string, boolean>;
  /** Valor de WHATSAPP_OTP_DELIVERY (modo de envio do código). */
  otpDelivery: string | null;
  /** Rodou a migração da tabela de canais das lojas? */
  channelsTableReady: boolean;
};

export type ChecklistItem = { id: string; label: string; ok: boolean; hint: string };

const any = (has: Record<string, boolean>, ...names: string[]) => names.some((n) => has[n]);

export function buildWhatsappChecklist({ has, otpDelivery, channelsTableReady }: ChecklistInput): ChecklistItem[] {
  return [
    {
      id: "platform-number",
      label: "Número da plataforma (código de acesso e notinha do dono)",
      ok: any(has, "PLATFORM_WHATSAPP_PHONE_NUMBER_ID") && any(has, "PLATFORM_WHATSAPP_ACCESS_TOKEN"),
      hint: "Defina PLATFORM_WHATSAPP_PHONE_NUMBER_ID e PLATFORM_WHATSAPP_ACCESS_TOKEN (token de usuário do sistema do app de verificação).",
    },
    {
      id: "otp-template",
      label: "Envio do código por modelo aprovado",
      ok: otpDelivery === "template" && any(has, "WHATSAPP_OTP_TEMPLATE"),
      hint: 'Defina WHATSAPP_OTP_DELIVERY="template" e WHATSAPP_OTP_TEMPLATE com o nome do modelo de autenticação aprovado (e WHATSAPP_OTP_TEMPLATE_LANG).',
    },
    {
      id: "verify-token",
      label: "Token de verificação do webhook",
      ok: any(has, "WHATSAPP_VERIFY_TOKEN", "WHATSAPP_WEBHOOK_VERIFY_TOKEN"),
      hint: "Defina WHATSAPP_VERIFY_TOKEN e digite o MESMO texto em Verificar token no webhook dos dois apps.",
    },
    {
      id: "app-secrets",
      label: "Segredo dos dois apps (assinatura do webhook)",
      ok: any(has, "WHATSAPP_APP_SECRET") && any(has, "WHATSAPP_APP_SECRET_2"),
      hint: "Coloque o App Secret do app de verificação em WHATSAPP_APP_SECRET e o do app do chatbot em WHATSAPP_APP_SECRET_2. Sem o segredo do app, toda mensagem é recusada.",
    },
    {
      id: "encryption-key",
      label: "Chave que cifra o token de cada loja",
      ok: any(has, "WHATSAPP_ENCRYPTION_KEY", "PAYMENTS_ENCRYPTION_KEY", "FISCAL_ENCRYPTION_KEY"),
      hint: "Defina WHATSAPP_ENCRYPTION_KEY (32 bytes em base64). Sem chave nenhuma não dá para conectar o número de uma loja.",
    },
    {
      id: "channels-table",
      label: "Tabela de números das lojas no banco",
      ok: channelsTableReady,
      hint: "Rode npm run db:migrate-whatsapp-channels no banco de produção.",
    },
    {
      id: "gemini",
      label: "Chave da IA (Malu e leitura de notinhas)",
      ok: any(has, "GEMINI_API_KEY"),
      hint: "Defina GEMINI_API_KEY.",
    },
  ];
}

/** Endereço do webhook para colar na Meta (os dois apps usam o mesmo). */
export function webhookUrl(panelHost: string | null | undefined): string | null {
  const host = (panelHost ?? "").trim();
  return host ? `https://${host}/api/webhooks/whatsapp` : null;
}
