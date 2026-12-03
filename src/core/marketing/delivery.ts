/**
 * Entrega das mensagens automáticas: o que a Meta aceitou, entregou, o cliente leu e o que falhou. Regra PURA.
 * "Aceita" não é "entregue": a confirmação chega depois, pelo webhook (`statuses`).
 */

export type DeliveryStatus = "SENT" | "DELIVERED" | "READ" | "FAILED";
export type DeliveryKind = "CAMPAIGN" | "CART" | "REOPEN" | "CHAT" | "MILES" | "TEST";

export const DELIVERY_KIND_LABEL: Record<DeliveryKind, string> = {
  CAMPAIGN: "Resgate e 2º pedido",
  CART: "Carrinho abandonado",
  REOPEN: "Aviso de loja aberta",
  CHAT: "Convite a quem não pediu",
  MILES: "Saldo vencendo",
  TEST: "Teste do operador",
};

export const DELIVERY_STATUS_LABEL: Record<DeliveryStatus, string> = {
  SENT: "Aceita, aguardando entrega",
  DELIVERED: "Entregue",
  READ: "Lida",
  FAILED: "Falhou",
};

/** Pedido feito até este prazo depois de uma mensagem conta como resultado dela. */
export const REMARKETING_ATTRIBUTION_MS = 72 * 60 * 60 * 1000;

/** ID que a Meta devolve ao aceitar um envio (nulo se a resposta não o trouxer). */
export function sentWamid(response: unknown): string | null {
  const id = (response as { messages?: Array<{ id?: unknown }> } | null | undefined)?.messages?.[0]?.id;
  return typeof id === "string" && id ? id : null;
}

export type StatusUpdate = {
  phoneNumberId: string | undefined;
  wamid: string;
  status: DeliveryStatus;
  at: Date;
  errorCode: number | null;
  errorText: string;
};

type MetaStatus = {
  id?: unknown;
  status?: unknown;
  timestamp?: unknown;
  errors?: Array<{ code?: unknown; title?: unknown; message?: unknown; error_data?: { details?: unknown } }>;
};

type MetaStatusPayload = {
  entry?: Array<{ changes?: Array<{ value?: { metadata?: { phone_number_id?: string }; statuses?: MetaStatus[] } }> }>;
};

const META_STATUS: Record<string, DeliveryStatus> = { sent: "SENT", delivered: "DELIVERED", read: "READ", failed: "FAILED" };

/** Confirmações de entrega presentes num evento do webhook da Meta. O telefone do destinatário não é lido. */
export function extractStatusUpdates(payload: unknown, now: Date = new Date()): StatusUpdate[] {
  const updates: StatusUpdate[] = [];
  for (const entry of (payload as MetaStatusPayload | null)?.entry ?? []) {
    for (const change of entry.changes ?? []) {
      for (const item of change.value?.statuses ?? []) {
        const status = META_STATUS[String(item.status)];
        if (!status || typeof item.id !== "string" || !item.id) continue;
        const seconds = Number(item.timestamp);
        const error = item.errors?.[0];
        const detail = error?.error_data?.details ?? error?.message ?? error?.title;
        updates.push({
          phoneNumberId: change.value?.metadata?.phone_number_id,
          wamid: item.id,
          status,
          at: Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000) : now,
          errorCode: typeof error?.code === "number" ? error.code : null,
          errorText: typeof detail === "string" ? detail.replace(/\d{10,15}/g, "***").slice(0, 200) : "",
        });
      }
    }
  }
  return updates;
}

export type DeliveryTotals = {
  /** Aceitas pela Meta (todas as registradas). */
  accepted: number;
  /** Chegaram ao aparelho (entregues ou lidas). */
  delivered: number;
  read: number;
  failed: number;
  /** Aceitas e ainda sem entrega nem falha. */
  waiting: number;
  /** Receberam alguma confirmação da Meta. */
  confirmed: number;
};

export function summarizeDeliveries(rows: readonly { status: string; statusAt: Date | null }[]): DeliveryTotals {
  const totals: DeliveryTotals = { accepted: 0, delivered: 0, read: 0, failed: 0, waiting: 0, confirmed: 0 };
  for (const row of rows) {
    totals.accepted++;
    if (row.statusAt) totals.confirmed++;
    if (row.status === "FAILED") totals.failed++;
    else if (row.status === "READ") {
      totals.read++;
      totals.delivered++;
    } else if (row.status === "DELIVERED") totals.delivered++;
    else totals.waiting++;
  }
  return totals;
}
