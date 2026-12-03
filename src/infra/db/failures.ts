import { and, count, desc, eq, gte, inArray, like, sql } from "drizzle-orm";

import { db } from "@/infra/db";
import {
  marketingSends,
  orders,
  payments,
  whatsappFollowups,
  whatsappMessages,
  type PaymentStatus,
} from "@/infra/db/schema";
import { loadFailedPrintJobs } from "@/infra/printing/agent";
import { maskPhone } from "@/infra/security/mask";

export type FailurePeriod = "24h" | "7d" | "30d";

export const FAILURE_PERIOD_LABELS: Record<FailurePeriod, string> = {
  "24h": "Últimas 24 h",
  "7d": "7 dias",
  "30d": "30 dias",
};

const PERIOD_MS: Record<FailurePeriod, number> = {
  "24h": 24 * 60 * 60_000,
  "7d": 7 * 24 * 60 * 60_000,
  "30d": 30 * 24 * 60 * 60_000,
};

export function parseFailurePeriod(value: string | undefined): FailurePeriod {
  return value === "7d" || value === "30d" ? value : "24h";
}

/** Linhas mostradas por seção (as mais recentes); o total real vem em `total`. */
const ROW_LIMIT = 30;

export type FailureSection<T> = { total: number; rows: T[] };

export type FailuresReport = {
  period: FailurePeriod;
  /** Pedido que não chegou ao PDV (Saipos) e o que exige ajuste manual lá. */
  saipos: FailureSection<{
    orderId: string;
    orderNumber: number;
    createdAt: string;
    kind: "SEND_FAILED" | "MANUAL_ADJUST";
    detail: string;
  }>;
  /** Cobrança online que falhou. */
  payments: FailureSection<{ orderNumber: number; method: string; amountCents: number; createdAt: string; status: PaymentStatus }>;
  /** Mensagens automáticas do WhatsApp (fila de retornos) que a Meta recusou. */
  followups: FailureSection<{ kind: string; phone: string; createdAt: string; outcome: string }>;
  /** Campanhas (resgate, segundo pedido) que a Meta recusou. */
  campaigns: FailureSection<{ segment: string; phone: string; createdAt: string; outcome: string }>;
  /** Conversas em que o bot desistiu e o cliente ficou sem resposta. */
  inbox: FailureSection<{ phone: string; at: string }>;
  /** Comandas que o agente de impressão não conseguiu imprimir (impressora desligada, sem papel, driver...). */
  printJobs: FailureSection<{ orderNumber: number | null; kind: string; createdAt: string; lastError: string }>;
  /** Não são erro: mensagens que deixaram de sair por falta de template ou de carrinho salvo. */
  discarded: { reason: "WINDOW_EXPIRED_NO_TEMPLATE" | "NO_SAVED_CART" | "WAITING_TEMPLATE"; source: "followups" | "campaigns"; total: number }[];
  /** Soma das seções de falha real (sem as descartadas). */
  totalFailures: number;
};

const iso = (d: Date) => d.toISOString();

/** Tudo o que deu errado no período, num lugar só. Só leitura; roda quando o dono abre a tela. */
export async function loadFailuresReport(tenantId: string, period: FailurePeriod, now: Date = new Date()): Promise<FailuresReport> {
  const since = new Date(now.getTime() - PERIOD_MS[period]);

  const saiposWhere = and(
    eq(orders.tenantId, tenantId),
    gte(orders.createdAt, since),
    sql`(${orders.saiposSyncStatus} = 'FAILED' or ${orders.saiposCancelStatus} = 'MANUAL_ACTION_REQUIRED')`,
  );
  const paymentsWhere = and(eq(orders.tenantId, tenantId), eq(payments.status, "FAILED"), gte(payments.createdAt, since));
  const followupsWhere = and(eq(whatsappFollowups.tenantId, tenantId), eq(whatsappFollowups.status, "CANCELLED"), like(whatsappFollowups.outcome, "SEND_FAILED%"), gte(whatsappFollowups.createdAt, since));
  const campaignsWhere = and(eq(marketingSends.tenantId, tenantId), eq(marketingSends.status, "FAILED"), gte(marketingSends.createdAt, since));
  // Ao esgotar as tentativas o bot dá o item como processado e grava este registro de sistema (ver inbox.ts: alertStore).
  const inboxWhere = and(
    eq(whatsappMessages.tenantId, tenantId),
    eq(whatsappMessages.role, "system"),
    like(whatsappMessages.content, "HANDOFF: o assistente não conseguiu responder%"),
    gte(whatsappMessages.createdAt, since),
  );

  const failedPrints = await loadFailedPrintJobs(tenantId, since, ROW_LIMIT);
  const [
    saiposRows,
    [saiposTotal],
    paymentRows,
    [paymentTotal],
    followupRows,
    [followupTotal],
    campaignRows,
    [campaignTotal],
    inboxRows,
    [inboxTotal],
    discardedFollowups,
    [discardedCampaigns],
  ] = await Promise.all([
    db
      .select({
        orderId: orders.id,
        orderNumber: orders.orderNumber,
        createdAt: orders.createdAt,
        syncStatus: orders.saiposSyncStatus,
        lastError: orders.saiposLastError,
      })
      .from(orders)
      .where(saiposWhere)
      .orderBy(desc(orders.createdAt))
      .limit(ROW_LIMIT),
    db.select({ n: count() }).from(orders).where(saiposWhere),
    db
      .select({
        orderNumber: orders.orderNumber,
        method: payments.method,
        amountCents: payments.amountCents,
        createdAt: payments.createdAt,
        status: payments.status,
      })
      .from(payments)
      .innerJoin(orders, eq(orders.id, payments.orderId))
      .where(paymentsWhere)
      .orderBy(desc(payments.createdAt))
      .limit(ROW_LIMIT),
    db.select({ n: count() }).from(payments).innerJoin(orders, eq(orders.id, payments.orderId)).where(paymentsWhere),
    db
      .select({ kind: whatsappFollowups.kind, phone: whatsappFollowups.phone, createdAt: whatsappFollowups.createdAt, outcome: whatsappFollowups.outcome })
      .from(whatsappFollowups)
      .where(followupsWhere)
      .orderBy(desc(whatsappFollowups.createdAt))
      .limit(ROW_LIMIT),
    db.select({ n: count() }).from(whatsappFollowups).where(followupsWhere),
    db
      .select({ segment: marketingSends.segment, phone: marketingSends.phone, createdAt: marketingSends.createdAt, outcome: marketingSends.outcome })
      .from(marketingSends)
      .where(campaignsWhere)
      .orderBy(desc(marketingSends.createdAt))
      .limit(ROW_LIMIT),
    db.select({ n: count() }).from(marketingSends).where(campaignsWhere),
    db
      .select({ phone: whatsappMessages.phone, at: whatsappMessages.createdAt })
      .from(whatsappMessages)
      .where(inboxWhere)
      .orderBy(desc(whatsappMessages.createdAt))
      .limit(ROW_LIMIT),
    db.select({ n: count() }).from(whatsappMessages).where(inboxWhere),
    db
      .select({ outcome: whatsappFollowups.outcome, n: count() })
      .from(whatsappFollowups)
      .where(
        and(
          eq(whatsappFollowups.tenantId, tenantId),
          eq(whatsappFollowups.status, "SKIPPED"),
          inArray(whatsappFollowups.outcome, ["WINDOW_EXPIRED_NO_TEMPLATE", "NO_SAVED_CART"]),
          gte(whatsappFollowups.createdAt, since),
        ),
      )
      .groupBy(whatsappFollowups.outcome),
    db
      .select({ n: count() })
      .from(marketingSends)
      .where(
        and(
          eq(marketingSends.tenantId, tenantId),
          eq(marketingSends.status, "SKIPPED"),
          eq(marketingSends.outcome, "WAITING_TEMPLATE"),
          gte(marketingSends.createdAt, since),
        ),
      ),
  ]);

  const discarded: FailuresReport["discarded"] = [
    ...discardedFollowups
      .filter((r): r is { outcome: "WINDOW_EXPIRED_NO_TEMPLATE" | "NO_SAVED_CART"; n: number } => !!r.outcome)
      .map((r) => ({ reason: r.outcome, source: "followups" as const, total: r.n })),
    ...((discardedCampaigns?.n ?? 0) > 0 ? [{ reason: "WAITING_TEMPLATE" as const, source: "campaigns" as const, total: discardedCampaigns.n }] : []),
  ];

  const saipos = {
    total: saiposTotal?.n ?? 0,
    rows: saiposRows.map((r) => ({
      orderId: r.orderId,
      orderNumber: r.orderNumber,
      createdAt: iso(r.createdAt),
      kind: r.syncStatus === "FAILED" ? ("SEND_FAILED" as const) : ("MANUAL_ADJUST" as const),
      detail: (r.lastError ?? "").slice(0, 240),
    })),
  };
  const paymentsSection = {
    total: paymentTotal?.n ?? 0,
    rows: paymentRows.map((r) => ({ ...r, createdAt: iso(r.createdAt) })),
  };
  const followups = {
    total: followupTotal?.n ?? 0,
    rows: followupRows.map((r) => ({ kind: r.kind, phone: maskPhone(r.phone), createdAt: iso(r.createdAt), outcome: r.outcome ?? "" })),
  };
  const campaigns = {
    total: campaignTotal?.n ?? 0,
    rows: campaignRows.map((r) => ({ segment: r.segment, phone: maskPhone(r.phone), createdAt: iso(r.createdAt), outcome: r.outcome ?? "" })),
  };
  const inbox = {
    total: inboxTotal?.n ?? 0,
    rows: inboxRows.map((r) => ({ phone: maskPhone(r.phone), at: iso(r.at) })),
  };

  const printJobsSection = {
    total: failedPrints.total,
    rows: failedPrints.rows.map((r) => ({ orderNumber: r.orderNumber, kind: r.kind, createdAt: iso(r.createdAt), lastError: r.lastError ?? "" })),
  };

  return {
    period,
    saipos,
    printJobs: printJobsSection,
    payments: paymentsSection,
    followups,
    campaigns,
    inbox,
    discarded,
    totalFailures: saipos.total + paymentsSection.total + followups.total + campaigns.total + inbox.total + printJobsSection.total,
  };
}
