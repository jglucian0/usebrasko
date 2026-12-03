/**
 * Webhook recusado (token ou assinatura errados) vira alerta. Qualquer um pode chamar uma rota pública, então o mesmo
 * problema grava no máximo uma vez a cada 10 min por instância.
 */
import { raiseAlert } from "./alerts";

const THROTTLE_MS = 10 * 60_000;
const lastByKey = new Map<string, number>();

const MESSAGES = {
  asaas: "O aviso de pagamento do Asaas foi recusado (token diferente do cadastrado). Pedidos pagos podem ficar sem baixa.",
  saipos: "O aviso de status da Saipos foi recusado (segredo diferente do cadastrado).",
  whatsapp: "Uma chamada ao webhook do WhatsApp veio com assinatura inválida. Se as mensagens pararam, confira o segredo do app da Meta.",
} as const;

export async function noteWebhookRefusal(source: keyof typeof MESSAGES, tenantId: string | null = null, now: Date = new Date()): Promise<void> {
  const key = `webhook:${source}:${tenantId ?? "servidor"}`;
  if (now.getTime() - (lastByKey.get(key) ?? 0) < THROTTLE_MS) return;
  lastByKey.set(key, now.getTime());
  await raiseAlert({ key, kind: "WEBHOOK", tenantId, message: MESSAGES[source] }, now);
}

export function resetWebhookRefusalThrottle(): void {
  lastByKey.clear();
}
