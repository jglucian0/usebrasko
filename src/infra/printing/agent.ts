import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

import { and, asc, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";

import { printReasonFor, PRINT_FRESH_WINDOW_MS, PRINT_REASON_NOTICE, type PrintReason, type PrintSettings } from "@/core/store/print-settings";
import { db } from "@/infra/db";
import { loadAdminOrders } from "@/infra/db/admin-orders";
import { orders, printAgents, printJobs, tenants, type PrintJobStatus } from "@/infra/db/schema";
import { loadStoreSettings } from "@/infra/db/store-settings";
import { bytesToBase64 } from "@/lib/escpos";
import { buildTicketEscPos } from "@/lib/escpos-ticket";
import { sampleOrderForPrint } from "@/lib/print-sample";

/** Agente sem aparecer por este tempo é tratado como desligado (a tela avisa e o navegador volta a poder imprimir). */
export const AGENT_ONLINE_MS = 60_000;
/** Comanda entregue ao agente que não deu resposta neste tempo volta para a fila (agente caiu no meio). */
const STALE_PRINTING_MS = 90_000;
const MAX_ATTEMPTS = 3;
/** Quantas comandas entram na fila por consulta: evita rajada se alguém ligar a função com muita coisa pendente. */
const MAX_NEW_JOBS_PER_POLL = 10;

/* ------------------------------------------------------------------ */
/* Chave do agente                                                     */
/* ------------------------------------------------------------------ */

const hashToken = (token: string): string => createHash("sha256").update(token).digest("hex");

/** Gera uma chave nova (a anterior deixa de valer) e devolve o texto UMA vez; só o hash fica guardado. */
export async function rotateAgentKey(tenantId: string): Promise<string> {
  const token = `pba_${randomBytes(24).toString("base64url")}`;
  await db
    .insert(printAgents)
    .values({ tenantId, tokenHash: hashToken(token) })
    .onConflictDoUpdate({ target: printAgents.tenantId, set: { tokenHash: hashToken(token), lastSeenAt: null } });
  return token;
}

/** Agente dono da chave do cabeçalho `Authorization: Bearer ...` ou null. */
export async function authenticateAgent(header: string | null): Promise<{ tenantId: string } | null> {
  if (!header?.startsWith("Bearer ")) return null;
  const token = header.slice(7).trim();
  if (!/^pba_[A-Za-z0-9_-]{20,80}$/.test(token)) return null;
  const hash = hashToken(token);
  const [row] = await db.select({ tenantId: printAgents.tenantId, tokenHash: printAgents.tokenHash }).from(printAgents).where(eq(printAgents.tokenHash, hash)).limit(1);
  if (!row) return null;
  const a = Buffer.from(row.tokenHash);
  const b = Buffer.from(hash);
  return a.length === b.length && timingSafeEqual(a, b) ? { tenantId: row.tenantId } : null;
}

export async function touchAgent(tenantId: string, now: Date = new Date()): Promise<void> {
  await db.update(printAgents).set({ lastSeenAt: now }).where(eq(printAgents.tenantId, tenantId));
}

export type AgentStatus = { configured: boolean; lastSeenAt: string | null; online: boolean };

export async function getAgentStatus(tenantId: string, now: Date = new Date()): Promise<AgentStatus> {
  const [row] = await db.select({ lastSeenAt: printAgents.lastSeenAt }).from(printAgents).where(eq(printAgents.tenantId, tenantId)).limit(1);
  if (!row) return { configured: false, lastSeenAt: null, online: false };
  return {
    configured: true,
    lastSeenAt: row.lastSeenAt ? row.lastSeenAt.toISOString() : null,
    online: !!row.lastSeenAt && now.getTime() - row.lastSeenAt.getTime() < AGENT_ONLINE_MS,
  };
}

/* ------------------------------------------------------------------ */
/* Fila                                                                */
/* ------------------------------------------------------------------ */

async function storeInfo(tenantId: string): Promise<{ storeName: string; storePhone: string | null; etaMinutes: number }> {
  const [tenant] = await db.select({ name: tenants.name, phoneWhatsapp: tenants.phoneWhatsapp }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  const settings = await loadStoreSettings(tenantId);
  return { storeName: tenant?.name ?? "Passaporte Burguer", storePhone: tenant?.phoneWhatsapp ?? null, etaMinutes: settings?.estimatedDeliveryMinutes ?? 40 };
}

/**
 * Pedidos que a regra manda imprimir agora entram na fila. A reserva (`printed_at`) é um UPDATE atômico: se o navegador
 * da cozinha ou outra consulta chegou antes, este pedido não entra de novo.
 */
export async function enqueueDuePrintJobs(tenantId: string, settings: PrintSettings, now: Date = new Date()): Promise<number> {
  if (settings.mode === "OFF") return 0;
  const candidates = await db
    .select({ id: orders.id, status: orders.status, saiposSyncStatus: orders.saiposSyncStatus, printedAt: orders.printedAt, updatedAt: orders.updatedAt })
    .from(orders)
    .where(
      and(
        eq(orders.tenantId, tenantId),
        sql`${orders.printedAt} is null`,
        inArray(orders.status, ["RECEIVED", "PREPARING"]),
        gte(orders.updatedAt, new Date(now.getTime() - PRINT_FRESH_WINDOW_MS)),
      ),
    )
    .orderBy(asc(orders.createdAt))
    .limit(MAX_NEW_JOBS_PER_POLL * 3);

  const due: { id: string; reason: PrintReason }[] = [];
  for (const c of candidates) {
    const reason = printReasonFor(
      { status: c.status, saiposSyncStatus: c.saiposSyncStatus, printedAt: null, updatedAt: c.updatedAt.toISOString() },
      settings,
      now.getTime(),
    );
    if (reason) due.push({ id: c.id, reason });
    if (due.length >= MAX_NEW_JOBS_PER_POLL) break;
  }
  if (due.length === 0) return 0;

  const claimed: { id: string; reason: PrintReason }[] = [];
  for (const item of due) {
    const won = await db
      .update(orders)
      .set({ printedAt: now, printReason: item.reason })
      .where(and(eq(orders.id, item.id), eq(orders.tenantId, tenantId), sql`${orders.printedAt} is null`))
      .returning({ id: orders.id });
    if (won.length > 0) claimed.push(item);
  }
  if (claimed.length === 0) return 0;

  const [views, store] = await Promise.all([loadAdminOrders(tenantId, { ids: claimed.map((c) => c.id) }), storeInfo(tenantId)]);
  const byId = new Map(views.map((v) => [v.id, v]));
  const rows = claimed.flatMap((c) => {
    const order = byId.get(c.id);
    if (!order) return [];
    const payload = bytesToBase64(
      buildTicketEscPos(order, {
        ...store,
        paperWidth: settings.paperWidth,
        codepage: settings.codepage,
        notice: PRINT_REASON_NOTICE[c.reason],
      }),
    );
    return [{ tenantId, orderId: c.id, kind: "ORDER", reason: c.reason, payload }];
  });
  if (rows.length > 0) await db.insert(printJobs).values(rows);
  return rows.length;
}

/** Comanda de teste (Config → Impressão): vai pela mesma fila e pelo mesmo agente. */
export async function queueTestPrint(tenantId: string, settings: PrintSettings): Promise<string> {
  const store = await storeInfo(tenantId);
  const payload = bytesToBase64(
    buildTicketEscPos(sampleOrderForPrint(), { ...store, paperWidth: settings.paperWidth, codepage: settings.codepage, notice: "TESTE DE IMPRESSAO - ACENTOS: acao, pao, cafe" }),
  );
  const [row] = await db.insert(printJobs).values({ tenantId, kind: "TEST", payload }).returning({ id: printJobs.id });
  return row.id;
}

export type AgentJob = { id: string; payload: string; copies: number };

/**
 * Entrega ao agente as comandas pendentes (e devolve à fila as que ficaram sem resposta). Cada comanda sai UMA vez por
 * entrega: o status vira PRINTING na mesma instrução, então duas consultas simultâneas não pegam a mesma.
 */
export async function claimPrintJobs(tenantId: string, copies: number, now: Date = new Date()): Promise<AgentJob[]> {
  const staleBefore = new Date(now.getTime() - STALE_PRINTING_MS);
  await db
    .update(printJobs)
    .set({ status: "PENDING" })
    .where(and(eq(printJobs.tenantId, tenantId), eq(printJobs.status, "PRINTING"), lt(printJobs.claimedAt, staleBefore), lt(printJobs.attempts, MAX_ATTEMPTS)));
  await db
    .update(printJobs)
    .set({ status: "FAILED", lastError: "Sem resposta do agente depois de várias tentativas." })
    .where(and(eq(printJobs.tenantId, tenantId), eq(printJobs.status, "PRINTING"), lt(printJobs.claimedAt, staleBefore), sql`${printJobs.attempts} >= ${MAX_ATTEMPTS}`));

  const pending = await db
    .select({ id: printJobs.id })
    .from(printJobs)
    .where(and(eq(printJobs.tenantId, tenantId), eq(printJobs.status, "PENDING")))
    .orderBy(asc(printJobs.createdAt))
    .limit(5);
  if (pending.length === 0) return [];

  const claimed = await db
    .update(printJobs)
    .set({ status: "PRINTING", claimedAt: now, attempts: sql`${printJobs.attempts} + 1` })
    .where(and(inArray(printJobs.id, pending.map((p) => p.id)), eq(printJobs.status, "PENDING")))
    .returning({ id: printJobs.id, payload: printJobs.payload, kind: printJobs.kind });
  return claimed.map((j) => ({ id: j.id, payload: j.payload, copies: j.kind === "ORDER" ? copies : 1 }));
}

/** O agente diz se imprimiu. Falha volta para a fila até esgotar as tentativas. */
export async function reportPrintResult(tenantId: string, jobId: string, ok: boolean, error: string | null, now: Date = new Date()): Promise<boolean> {
  const [job] = await db
    .select({ attempts: printJobs.attempts })
    .from(printJobs)
    .where(and(eq(printJobs.id, jobId), eq(printJobs.tenantId, tenantId), eq(printJobs.status, "PRINTING")))
    .limit(1);
  if (!job) return false;
  const status: PrintJobStatus = ok ? "DONE" : job.attempts >= MAX_ATTEMPTS ? "FAILED" : "PENDING";
  await db
    .update(printJobs)
    .set({ status, lastError: ok ? null : (error ?? "Erro desconhecido").slice(0, 300), printedAt: ok ? now : null })
    .where(and(eq(printJobs.id, jobId), eq(printJobs.tenantId, tenantId)));
  return true;
}

export type PrintJobView = { id: string; status: PrintJobStatus; lastError: string | null; kind: string };

export async function getPrintJob(tenantId: string, jobId: string): Promise<PrintJobView | null> {
  const [row] = await db
    .select({ id: printJobs.id, status: printJobs.status, lastError: printJobs.lastError, kind: printJobs.kind })
    .from(printJobs)
    .where(and(eq(printJobs.id, jobId), eq(printJobs.tenantId, tenantId)))
    .limit(1);
  return row ?? null;
}

/** Comandas que não saíram (FAILED) no período, para a tela de Falhas. */
export async function loadFailedPrintJobs(tenantId: string, since: Date, limit = 30) {
  const where = and(eq(printJobs.tenantId, tenantId), eq(printJobs.status, "FAILED"), gte(printJobs.createdAt, since));
  const [rows, [total]] = await Promise.all([
    db
      .select({ id: printJobs.id, orderNumber: orders.orderNumber, kind: printJobs.kind, lastError: printJobs.lastError, createdAt: printJobs.createdAt })
      .from(printJobs)
      .leftJoin(orders, eq(orders.id, printJobs.orderId))
      .where(where)
      .orderBy(desc(printJobs.createdAt))
      .limit(limit),
    db.select({ n: sql<number>`count(*)::int` }).from(printJobs).where(where),
  ]);
  return { total: total?.n ?? 0, rows };
}
