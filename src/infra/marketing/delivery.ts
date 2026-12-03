/** Registro das mensagens automáticas, das confirmações da Meta e do resultado em pedidos. Tudo filtrado por loja. */
import { and, eq, gte, sql } from "drizzle-orm";

import { sendFailureOutcome } from "@/core/failures/send-failure";
import {
  REMARKETING_ATTRIBUTION_MS,
  sentWamid,
  summarizeDeliveries,
  type DeliveryKind,
  type DeliveryStatus,
  type DeliveryTotals,
  type StatusUpdate,
} from "@/core/marketing/delivery";
import { db } from "@/infra/db";
import { isUndefinedTable } from "@/infra/db/errors";
import { coupons, marketingRunStatus, marketingSends, whatsappDeliveries, whatsappFollowups } from "@/infra/db/schema";
import { maskPhone } from "@/infra/security/mask";
import { errorSummary } from "@/infra/whatsapp/log";

import { ordersAfterMessages } from "./recovery-report";

const DAY_MS = 24 * 60 * 60 * 1000;

export type TrackInput = {
  tenantId: string;
  kind: DeliveryKind;
  phone: string;
  /** Resposta da Meta ao envio: dela sai o ID que a confirmação vai citar. */
  response: unknown;
  template: string | null;
  sourceId?: string | null;
  now?: Date;
};

/** Anota uma mensagem aceita. Nunca lança: a mensagem já saiu. */
export async function trackSend(input: TrackInput): Promise<void> {
  const wamid = sentWamid(input.response);
  if (!wamid) return;
  try {
    await db
      .insert(whatsappDeliveries)
      .values({
        tenantId: input.tenantId,
        wamid,
        kind: input.kind,
        phone: input.phone,
        template: input.template,
        sourceId: input.sourceId ?? null,
        sentAt: input.now ?? new Date(),
      })
      .onConflictDoNothing();
  } catch (error) {
    console.error("[entrega] não registrou o envio:", errorSummary(error));
  }
}

/**
 * Aplica uma confirmação. Os eventos podem chegar fora de ordem e repetidos: o status só avança, e uma falha nunca
 * desfaz uma entrega. Mensagens que não registramos (respostas do bot, avisos de pedido) são ignoradas.
 */
export async function applyStatusUpdate(tenantId: string, update: StatusUpdate): Promise<void> {
  const t = whatsappDeliveries;
  const at = update.at.toISOString();
  const deliveredAt = sql`coalesce(${t.deliveredAt}, ${at}::timestamptz)`;
  const change =
    update.status === "READ"
      ? { status: "READ", readAt: sql`coalesce(${t.readAt}, ${at}::timestamptz)`, deliveredAt }
      : update.status === "DELIVERED"
        ? { status: sql<string>`case when ${t.status} = 'READ' then 'READ' else 'DELIVERED' end`, deliveredAt }
        : update.status === "FAILED"
          ? {
              status: sql<string>`case when ${t.status} in ('DELIVERED', 'READ') then ${t.status} else 'FAILED' end`,
              failedAt: sql`coalesce(${t.failedAt}, ${at}::timestamptz)`,
              errorCode: update.errorCode,
              errorText: update.errorText,
            }
          : {};
  const [row] = await db
    .update(t)
    .set({ ...change, statusAt: update.at })
    .where(and(eq(t.tenantId, tenantId), eq(t.wamid, update.wamid)))
    .returning({ kind: t.kind, status: t.status, sourceId: t.sourceId });
  if (row?.status === "FAILED" && row.sourceId) await markSourceFailed(tenantId, row.kind, row.sourceId, update);
}

/** A Meta aceitou e depois não entregou: o envio deixa de contar como feito e aparece em Falhas com o motivo. */
async function markSourceFailed(tenantId: string, kind: string, sourceId: string, update: StatusUpdate): Promise<void> {
  const outcome = sendFailureOutcome(`Meta ${update.errorCode ? `#${update.errorCode}` : ""}: ${update.errorText}`);
  if (kind === "CAMPAIGN") {
    const [send] = await db
      .update(marketingSends)
      .set({ status: "FAILED", outcome })
      .where(and(eq(marketingSends.tenantId, tenantId), eq(marketingSends.id, sourceId), eq(marketingSends.status, "SENT")))
      .returning({ couponId: marketingSends.couponId });
    if (send?.couponId) {
      await db.update(coupons).set({ isActive: false }).where(and(eq(coupons.tenantId, tenantId), eq(coupons.id, send.couponId)));
    }
    return;
  }
  await db
    .update(whatsappFollowups)
    .set({ status: "CANCELLED", outcome })
    .where(and(eq(whatsappFollowups.tenantId, tenantId), eq(whatsappFollowups.id, sourceId), eq(whatsappFollowups.status, "SENT")));
}

/** Guarda a última passagem da campanha. Nunca lança. */
export async function recordCampaignRun(
  tenantId: string,
  run: { reason?: string; candidates: number; sent: number; skipped: number; failed: number },
  now: Date,
): Promise<void> {
  const values = { ranAt: now, reason: run.reason ?? null, candidates: run.candidates, sent: run.sent, skipped: run.skipped, failed: run.failed };
  const lastSent = run.sent > 0 ? { lastSentAt: now } : {};
  try {
    await db
      .insert(marketingRunStatus)
      .values({ tenantId, ...values, ...lastSent })
      .onConflictDoUpdate({ target: marketingRunStatus.tenantId, set: { ...values, ...lastSent } });
  } catch (error) {
    console.error("[entrega] não registrou a passagem da campanha:", errorSummary(error));
  }
}

export type DeliveryRow = {
  id: string;
  kind: DeliveryKind;
  phone: string;
  template: string | null;
  status: DeliveryStatus;
  errorCode: number | null;
  errorText: string | null;
  sentAt: Date;
};

export type DeliveryReport = {
  days: number;
  totals: DeliveryTotals;
  byKind: { kind: DeliveryKind; totals: DeliveryTotals; orders: number; revenueCents: number }[];
  /** Pedidos reais até 72 h depois de uma mensagem (cada pedido conta uma vez no total). */
  orders: number;
  revenueCents: number;
  oldestUnconfirmedAt: Date | null;
  recent: DeliveryRow[];
};

export function toDeliveryRow(r: typeof whatsappDeliveries.$inferSelect): DeliveryRow {
  return {
    id: r.id,
    kind: r.kind as DeliveryKind,
    phone: maskPhone(r.phone),
    template: r.template,
    status: r.status as DeliveryStatus,
    errorCode: r.errorCode,
    errorText: r.errorText,
    sentAt: r.sentAt,
  };
}

/** Resultado das mensagens automáticas de uma loja. Os testes do operador ficam fora das contas. Nulo = sem a migração. */
export async function loadDeliveryReport(tenantId: string, days = 30): Promise<DeliveryReport | null> {
  const since = new Date(Date.now() - days * DAY_MS);
  let rows: (typeof whatsappDeliveries.$inferSelect)[];
  try {
    rows = await db
      .select()
      .from(whatsappDeliveries)
      .where(and(eq(whatsappDeliveries.tenantId, tenantId), gte(whatsappDeliveries.sentAt, since)));
  } catch (error) {
    if (isUndefinedTable(error)) return null;
    throw error;
  }
  const real = rows.filter((r) => r.kind !== "TEST").sort((a, b) => b.sentAt.getTime() - a.sentAt.getTime());
  const reached = real.filter((r) => r.status !== "FAILED");
  const all = await ordersAfterMessages(tenantId, since, reached, REMARKETING_ATTRIBUTION_MS);
  const byKind: DeliveryReport["byKind"] = [];
  for (const kind of new Set(real.map((r) => r.kind as DeliveryKind))) {
    const bought = await ordersAfterMessages(tenantId, since, reached.filter((r) => r.kind === kind), REMARKETING_ATTRIBUTION_MS);
    byKind.push({
      kind,
      totals: summarizeDeliveries(real.filter((r) => r.kind === kind)),
      orders: bought.length,
      revenueCents: bought.reduce((s, o) => s + o.totalCents, 0),
    });
  }
  const unconfirmed = real.filter((r) => !r.statusAt);
  return {
    days,
    totals: summarizeDeliveries(real),
    byKind,
    orders: all.length,
    revenueCents: all.reduce((s, o) => s + o.totalCents, 0),
    oldestUnconfirmedAt: unconfirmed.at(-1)?.sentAt ?? null,
    recent: real.slice(0, 15).map(toDeliveryRow),
  };
}
