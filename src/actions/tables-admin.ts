"use server";

import { and, asc, eq } from "drizzle-orm";
import { after } from "next/server";
import { z } from "zod";

import { dineInSettingsSchema, type DineInSettings } from "@/core/store/dine-in-settings";
import {
  assignWaiterSchema,
  cancelItemSchema,
  closeSessionSchema,
  mergeTablesSchema,
  moveSessionSchema,
  openTableSchema,
  reservationIdSchema,
  reservationInputSchema,
  placeTableOrderSchema,
  sessionIdSchema,
  tableActiveSchema,
  tableIdSchema,
  tableInputSchema,
  transferItemsSchema,
  unmergeTableSchema,
} from "@/core/schemas/tables";
import { getActiveAdminSession } from "@/infra/auth/active-session";
import type { AdminSession } from "@/infra/auth/session";
import { db } from "@/infra/db";
import { loadCatalog } from "@/infra/db/queries";
import { waiters } from "@/infra/db/schema";
import { recordServiceFee } from "@/infra/finance/ledger";
import { resyncOrderBooksAfterEdit, syncOrderBooks } from "@/infra/finance/order-books";
import { cancelOrderItem, transferItems } from "@/infra/tables/items";
import { enqueuePreBill, loadPreBillData } from "@/infra/printing/prebill";
import type { PreBillData } from "@/lib/escpos-prebill";
import {
  assignSessionWaiter,
  clearTableRequests,
  closeTableSession,
  createTableOrder,
  loadDineInSettings,
  loadSessionDetail,
  loadTablesBoard,
  mergeTables,
  moveTableSession,
  openTableSession,
  releaseTable,
  removeOrDeactivateTable,
  saveDineInSettings,
  saveTable,
  setTableActive,
  unmergeTable,
  type SessionDetail,
  type TableBoardRow,
} from "@/infra/tables/tables";
import { notifyReservation } from "@/infra/whatsapp/reservation-notify";
import { closeReservation, createReservation, loadUpcomingReservations, seatReservation, type ReservationRow } from "@/infra/tables/reservations";
import { CACHE_TAGS, revalidateStoreCache } from "@/lib/cache/cache-tags";
import { sendOrderToSaipos } from "@/lib/saipos";

import { failure, fromZod, success, type ActionResult } from "./result";

/** Mesas: operador (dono ou cozinha) usa o dia a dia; cadastro e configuração são do dono. */
async function guard<T>(fn: (session: AdminSession) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const session = await getActiveAdminSession();
  if (!session) return failure("Sessão expirada. Faça login novamente.");
  return fn(session);
}

async function guardOwner<T>(fn: (session: AdminSession) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  return guard(async (session) => {
    if (session.role !== "OWNER") return failure("Somente o proprietário pode fazer isso.");
    return fn(session);
  });
}

/** O módulo de salão precisa estar ligado em Config. */
async function requireDineIn(tenantId: string): Promise<DineInSettings | null> {
  const settings = await loadDineInSettings(tenantId);
  return settings.enabled ? settings : null;
}

/* ------------------------------------------------------------------ */
/* Leitura                                                             */
/* ------------------------------------------------------------------ */

export type TablesBoardData = {
  settings: DineInSettings;
  tables: TableBoardRow[];
  waiters: { id: string; name: string }[];
  reservations: ReservationRow[];
};

export async function getTablesBoard(): Promise<ActionResult<TablesBoardData>> {
  return guard(async (session) => {
    const [settings, tables, waiterRows, reservations] = await Promise.all([
      loadDineInSettings(session.tenantId),
      loadTablesBoard(session.tenantId),
      db
        .select({ id: waiters.id, name: waiters.name })
        .from(waiters)
        .where(and(eq(waiters.tenantId, session.tenantId), eq(waiters.isActive, true)))
        .orderBy(asc(waiters.name)),
      loadUpcomingReservations(session.tenantId),
    ]);
    return success({ settings, tables, waiters: waiterRows, reservations });
  });
}

export async function getSessionDetail(input: unknown): Promise<ActionResult<SessionDetail>> {
  return guard(async (session) => {
    const parsed = sessionIdSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const detail = await loadSessionDetail(session.tenantId, parsed.data.sessionId);
    return detail ? success(detail) : failure("Conta não encontrada.");
  });
}

export type TableMenuProduct = { id: string; name: string; priceCents: number; category: string };

/** Cardápio enxuto para lançar pedido no painel (preço só para exibir; o servidor recalcula). */
export async function getTableMenu(): Promise<ActionResult<TableMenuProduct[]>> {
  return guard(async (session) => {
    const catalog = await loadCatalog(session.tenantId);
    return success(
      catalog.flatMap((c) =>
        c.products
          .filter((p) => p.isAvailable)
          .map((p) => ({ id: p.id, name: p.name, priceCents: p.priceCents, category: c.name })),
      ),
    );
  });
}

/* ------------------------------------------------------------------ */
/* Operação do dia a dia                                               */
/* ------------------------------------------------------------------ */

export async function openTable(input: unknown): Promise<ActionResult<{ sessionId: string }>> {
  return guard(async (session) => {
    const parsed = openTableSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    if (!(await requireDineIn(session.tenantId))) return failure("O salão está desligado em Configurações.");
    const r = await openTableSession({ tenantId: session.tenantId, tableId: parsed.data.tableId, guests: parsed.data.guests, openedBy: "PANEL" });
    return r.ok ? success({ sessionId: r.sessionId }) : failure(r.error);
  });
}

export async function placeTableOrder(input: unknown): Promise<ActionResult<{ orderNumber: number; sessionId: string }>> {
  return guard(async (session) => {
    const parsed = placeTableOrderSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    if (!(await requireDineIn(session.tenantId))) return failure("O salão está desligado em Configurações.");

    const r = await createTableOrder({
      tenantId: session.tenantId,
      tableId: parsed.data.tableId,
      items: parsed.data.items,
      notes: parsed.data.notes,
      guests: parsed.data.guests,
      origin: "COUNTER",
      mayOpenTable: true,
      idempotencyKey: parsed.data.idempotencyKey,
    });
    if (!r.ok) return failure(r.error);

    const orderId = r.orderId;
    after(() => sendOrderToSaipos(orderId));
    if (r.status === "PREPARING") after(() => syncOrderBooks(orderId));
    return success({ orderNumber: r.orderNumber, sessionId: r.sessionId });
  });
}

export async function closeSession(
  input: unknown,
): Promise<ActionResult<{ totalCents: number; serviceFeeCents: number; changeCents: number }>> {
  return guard(async (session) => {
    const parsed = closeSessionSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);

    const r = await closeTableSession({
      tenantId: session.tenantId,
      sessionId: parsed.data.sessionId,
      applyServiceFee: parsed.data.applyServiceFee,
      payments: parsed.data.payments,
      guests: parsed.data.guests,
      closedBy: session.name,
    });
    if (!r.ok) return failure(r.error);

    // Razão e estoque (idempotentes): o meio de pagamento real já está gravado nos pedidos.
    const ids = r.orderIds;
    const { tenantId } = session;
    const closedSessionId = parsed.data.sessionId;
    after(async () => {
      await Promise.allSettled(ids.map((id) => syncOrderBooks(id)));
      // A taxa de serviço (não é receita) vai para a conta transitória 7.01, para a conciliação do extrato fechar.
      await recordServiceFee(tenantId, closedSessionId);
    });
    return success({ totalCents: r.bill.totalCents, serviceFeeCents: r.bill.serviceFeeCents, changeCents: r.changeCents });
  });
}

export async function releaseTableAction(input: unknown): Promise<ActionResult> {
  return guard(async (session) => {
    const parsed = tableIdSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    return (await releaseTable(session.tenantId, parsed.data.tableId)) ? success(null) : failure("A mesa tem conta aberta ou não existe.");
  });
}

export async function clearRequests(input: unknown): Promise<ActionResult> {
  return guard(async (session) => {
    const parsed = tableIdSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    await clearTableRequests(session.tenantId, parsed.data.tableId);
    return success(null);
  });
}

export async function moveSession(input: unknown): Promise<ActionResult> {
  return guard(async (session) => {
    const parsed = moveSessionSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const r = await moveTableSession(session.tenantId, parsed.data.sessionId, parsed.data.toTableId);
    return r.ok ? success(null) : failure(r.error);
  });
}

export async function assignWaiter(input: unknown): Promise<ActionResult> {
  return guard(async (session) => {
    const parsed = assignWaiterSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const ok = await assignSessionWaiter(session.tenantId, parsed.data.sessionId, parsed.data.waiterId);
    return ok ? success(null) : failure("Não foi possível atribuir o garçom (conta fechada ou garçom inativo).");
  });
}

/* ------------------------------------------------------------------ */
/* Cadastro e configuração (dono)                                      */
/* ------------------------------------------------------------------ */

export async function saveTableAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardOwner(async (session) => {
    const parsed = tableInputSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const r = await saveTable(session.tenantId, parsed.data);
    return r.ok ? success({ id: r.id }) : failure(r.error);
  });
}

export async function removeTableAction(input: unknown): Promise<ActionResult<{ deactivated: boolean }>> {
  return guardOwner(async (session) => {
    const parsed = tableIdSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const r = await removeOrDeactivateTable(session.tenantId, parsed.data.tableId);
    return r.ok ? success({ deactivated: r.deactivated }) : failure(r.error);
  });
}

export async function setTableActiveAction(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = tableActiveSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    return (await setTableActive(session.tenantId, parsed.data.tableId, parsed.data.isActive)) ? success(null) : failure("Mesa não encontrada.");
  });
}

export async function getDineInSettings(): Promise<ActionResult<DineInSettings>> {
  return guardOwner(async (session) => success(await loadDineInSettings(session.tenantId)));
}

export async function saveDineInSettingsAction(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = dineInSettingsSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    await saveDineInSettings(session.tenantId, parsed.data);
    // O polling do app do garçom lê o flag `enabled` do cache: invalida para valer na hora.
    revalidateStoreCache(CACHE_TAGS.storeConfig);
    return success(null);
  });
}

/* ------------------------------------------------------------------ */
/* Reservas                                                            */
/* ------------------------------------------------------------------ */

export async function createReservationAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guard(async (session) => {
    const parsed = reservationInputSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    if (!(await requireDineIn(session.tenantId))) return failure("O salão está desligado em Configurações.");
    const r = await createReservation(session.tenantId, parsed.data);
    if (!r.ok) return failure(r.error);
    const reservationId = r.id;
    after(() => notifyReservation(reservationId, "CONFIRMED"));
    return success({ id: reservationId });
  });
}

/** "Cancelar" (cliente desistiu) ou "Não veio" (passou do horário). */
export async function closeReservationAction(input: unknown): Promise<ActionResult> {
  return guard(async (session) => {
    const parsed = reservationIdSchema.extend({ status: z.enum(["CANCELED", "NO_SHOW"]) }).safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const ok = await closeReservation(session.tenantId, parsed.data.reservationId, parsed.data.status);
    return ok ? success(null) : failure("Reserva não encontrada ou já atendida.");
  });
}

/** "Chegou": abre a conta da mesa com as pessoas da reserva. */
export async function seatReservationAction(input: unknown): Promise<ActionResult<{ sessionId: string }>> {
  return guard(async (session) => {
    const parsed = reservationIdSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const r = await seatReservation(session.tenantId, parsed.data.reservationId);
    return r.ok ? success({ sessionId: r.sessionId }) : failure(r.error);
  });
}

/* ------------------------------------------------------------------ */
/* Junção de mesas                                                     */
/* ------------------------------------------------------------------ */

/** Junta mesas à conta aberta (festas, grupos grandes). */
export async function mergeTablesAction(input: unknown): Promise<ActionResult<{ merged: number }>> {
  return guard(async (session) => {
    const parsed = mergeTablesSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const r = await mergeTables(session.tenantId, parsed.data.sessionId, parsed.data.tableIds);
    return r.ok ? success({ merged: r.merged }) : failure(r.error);
  });
}

export async function unmergeTableAction(input: unknown): Promise<ActionResult> {
  return guard(async (session) => {
    const parsed = unmergeTableSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const ok = await unmergeTable(session.tenantId, parsed.data.sessionId, parsed.data.tableId);
    return ok ? success(null) : failure("Esta mesa não está junta a essa conta.");
  });
}

/* ------------------------------------------------------------------ */
/* Itens da conta: cancelar com motivo e transferir                     */
/* ------------------------------------------------------------------ */

/** Cancela um item (inclusive já enviado à cozinha). Motivo obrigatório; fica registrado quem cancelou e quando. */
export async function cancelItemAction(input: unknown): Promise<ActionResult<{ orderCanceled: boolean }>> {
  return guard(async (session) => {
    const parsed = cancelItemSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const r = await cancelOrderItem({ tenantId: session.tenantId, itemId: parsed.data.itemId, reason: parsed.data.reason, actorName: session.name });
    if (!r.ok) return failure(r.error);
    const orderId = r.orderId;
    after(() => resyncOrderBooksAfterEdit(orderId));
    return success({ orderCanceled: r.orderCanceled });
  });
}

/** Passa itens para outra mesa com conta aberta; as duas contas são recalculadas. */
export async function transferItemsAction(input: unknown): Promise<ActionResult<{ moved: number }>> {
  return guard(async (session) => {
    const parsed = transferItemsSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const r = await transferItems({ tenantId: session.tenantId, itemIds: parsed.data.itemIds, toSessionId: parsed.data.toSessionId, actorName: session.name });
    if (!r.ok) return failure(r.error);
    const { sourceOrderIds, newOrderIds } = r;
    after(async () => {
      for (const id of sourceOrderIds) await resyncOrderBooksAfterEdit(id);
      for (const id of newOrderIds) await syncOrderBooks(id);
    });
    return success({ moved: parsed.data.itemIds.length });
  });
}

/**
 * "Imprimir conferência": manda a pré-conta para a impressora do caixa (agente). Sem agente conectado devolve os dados
 * para o painel imprimir pelo navegador (`printed: false`).
 */
export async function printPreBillAction(input: unknown): Promise<ActionResult<{ printed: boolean; data: PreBillData | null }>> {
  return guard<{ printed: boolean; data: PreBillData | null }>(async (session) => {
    const parsed = sessionIdSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const r = await enqueuePreBill(session.tenantId, parsed.data.sessionId);
    if (r.ok) return success({ printed: true, data: null });
    if (r.reason === "NOT_FOUND") return failure("Conta não encontrada ou já fechada.");
    const data = await loadPreBillData(session.tenantId, parsed.data.sessionId);
    return data ? success({ printed: false, data }) : failure("Conta não encontrada ou já fechada.");
  });
}
