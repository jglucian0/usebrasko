import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, max, or, sql } from "drizzle-orm";

import { calculateCart } from "@/core/cart/calculate-cart";
import type { CartItemInput } from "@/core/schemas/cart";
import { resolveDineInSettings, type DineInSettings } from "@/core/store/dine-in-settings";
import type { SessionHistoryEntry } from "@/core/tables/item-ops";
import { calculateBill, checkPayments, type Bill, type BillPayment } from "@/core/tables/bill";
import { compareTableLabels, SALON_CUSTOMER_NAME, SALON_CUSTOMER_PHONE, tableNote } from "@/core/tables/salon-customer";
import { deriveTableState, RESERVATION_GRACE_MS, type TableState } from "@/core/tables/table-status";
import { db } from "@/infra/db";
import { isUndefinedTable, isUniqueViolation } from "@/infra/db/errors";
import { loadCatalog } from "@/infra/db/queries";
import {
  customers,
  diningTables,
  orderItems,
  orders,
  storeSettings,
  tableItemEvents,
  tableReservations,
  tableSessionLinks,
  tableSessions,
  waiters,
  type OrderOrigin,
  type TableSessionPayment,
} from "@/infra/db/schema";
import { recordTimelineEvent } from "@/infra/db/timeline";
import { isTenantSuspended, SUSPENDED_ORDER_ERROR } from "@/infra/tenant/suspension";

/* ------------------------------------------------------------------ */
/* Configurações do salão                                              */
/* ------------------------------------------------------------------ */

export async function loadDineInSettings(tenantId: string): Promise<DineInSettings> {
  const [row] = await db
    .select({ dineInSettings: storeSettings.dineInSettings })
    .from(storeSettings)
    .where(eq(storeSettings.tenantId, tenantId))
    .limit(1);
  return resolveDineInSettings(row?.dineInSettings);
}

export async function saveDineInSettings(tenantId: string, settings: DineInSettings): Promise<void> {
  const updated = await db
    .update(storeSettings)
    .set({ dineInSettings: settings })
    .where(eq(storeSettings.tenantId, tenantId))
    .returning({ id: storeSettings.id });
  if (updated.length === 0) throw new Error("Configurações da loja não encontradas.");
}

/* ------------------------------------------------------------------ */
/* Cliente técnico do salão                                            */
/* ------------------------------------------------------------------ */

export async function ensureSalonCustomer(tenantId: string): Promise<string> {
  const find = async () => {
    const [row] = await db
      .select({ id: customers.id })
      .from(customers)
      .where(and(eq(customers.tenantId, tenantId), eq(customers.phone, SALON_CUSTOMER_PHONE)))
      .limit(1);
    return row?.id ?? null;
  };
  const existing = await find();
  if (existing) return existing;
  await db
    .insert(customers)
    .values({ tenantId, name: SALON_CUSTOMER_NAME, phone: SALON_CUSTOMER_PHONE, isBlocked: true })
    .onConflictDoNothing();
  const created = await find();
  if (!created) throw new Error("Não foi possível criar o cliente do salão.");
  return created;
}

/* ------------------------------------------------------------------ */
/* Mesas (cadastro)                                                    */
/* ------------------------------------------------------------------ */

function newQrToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export type TableInput = { id?: string; label: string; seats: number; area: string | null };

export async function saveTable(tenantId: string, input: TableInput): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  try {
    if (input.id) {
      const updated = await db
        .update(diningTables)
        .set({ label: input.label, seats: input.seats, area: input.area })
        .where(and(eq(diningTables.id, input.id), eq(diningTables.tenantId, tenantId)))
        .returning({ id: diningTables.id });
      if (updated.length === 0) return { ok: false, error: "Mesa não encontrada." };
      // Mantém o nome gravado nos pedidos da conta aberta coerente com a mesa.
      await db
        .update(orders)
        .set({ tableLabel: input.label })
        .where(
          and(
            eq(orders.tenantId, tenantId),
            inArray(
              orders.tableSessionId,
              db
                .select({ id: tableSessions.id })
                .from(tableSessions)
                .where(and(eq(tableSessions.tenantId, tenantId), eq(tableSessions.tableId, input.id), eq(tableSessions.status, "OPEN"))),
            ),
          ),
        );
      return { ok: true, id: input.id };
    }
    const [row] = await db
      .insert(diningTables)
      .values({ tenantId, label: input.label, seats: input.seats, area: input.area, qrToken: newQrToken() })
      .returning({ id: diningTables.id });
    return { ok: true, id: row.id };
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, error: "Já existe uma mesa com esse nome." };
    throw error;
  }
}

/** Mesa com histórico não é apagada (os relatórios dependem dela): só desativada. */
export async function removeOrDeactivateTable(
  tenantId: string,
  tableId: string,
): Promise<{ ok: true; deactivated: boolean } | { ok: false; error: string }> {
  const [open] = await db
    .select({ id: tableSessions.id })
    .from(tableSessions)
    .where(and(eq(tableSessions.tableId, tableId), eq(tableSessions.tenantId, tenantId), eq(tableSessions.status, "OPEN")))
    .limit(1);
  if (open) return { ok: false, error: "A mesa tem conta aberta. Feche a conta antes." };

  const [used] = await db
    .select({ id: tableSessions.id })
    .from(tableSessions)
    .where(and(eq(tableSessions.tableId, tableId), eq(tableSessions.tenantId, tenantId)))
    .limit(1);
  if (used) {
    await db
      .update(diningTables)
      .set({ isActive: false })
      .where(and(eq(diningTables.id, tableId), eq(diningTables.tenantId, tenantId)));
    return { ok: true, deactivated: true };
  }
  await db.delete(diningTables).where(and(eq(diningTables.id, tableId), eq(diningTables.tenantId, tenantId)));
  return { ok: true, deactivated: false };
}

export async function setTableActive(tenantId: string, tableId: string, isActive: boolean): Promise<boolean> {
  const updated = await db
    .update(diningTables)
    .set({ isActive })
    .where(and(eq(diningTables.id, tableId), eq(diningTables.tenantId, tenantId)))
    .returning({ id: diningTables.id });
  return updated.length > 0;
}

/* ------------------------------------------------------------------ */
/* Painel de mesas                                                     */
/* ------------------------------------------------------------------ */

export type TableBoardSession = {
  id: string;
  openedAt: string;
  guests: number;
  openedBy: string;
  waiterId: string | null;
  waiterName: string | null;
  subtotalCents: number;
  ordersCount: number;
  /** Pedidos na cozinha (recebido/em preparo) e prontos esperando ser servidos. */
  kitchenCount: number;
  readyCount: number;
};

export type TableBoardRow = {
  id: string;
  label: string;
  seats: number;
  area: string | null;
  qrToken: string;
  isActive: boolean;
  state: TableState;
  callWaiterAt: string | null;
  billRequestedAt: string | null;
  /** Próxima reserva ativa da mesa (hora e nome), se houver. */
  nextReservationAt: string | null;
  reservationName: string | null;
  /** Esta mesa está JUNTA à conta de outra (nome da mesa principal); a conta é a mesma. */
  mergedInto: string | null;
  /** Mesas extras ligadas à conta desta mesa principal. */
  mergedWith: { id: string; label: string }[];
  session: TableBoardSession | null;
};

export async function loadTablesBoard(tenantId: string, now: number = Date.now()): Promise<TableBoardRow[]> {
  const [tables, sessions, bookings, links] = await Promise.all([
    db.select().from(diningTables).where(eq(diningTables.tenantId, tenantId)),
    db
      .select({
        id: tableSessions.id,
        tableId: tableSessions.tableId,
        openedAt: tableSessions.openedAt,
        guests: tableSessions.guests,
        openedBy: tableSessions.openedBy,
        waiterId: tableSessions.waiterId,
        waiterName: waiters.name,
      })
      .from(tableSessions)
      .leftJoin(waiters, eq(waiters.id, tableSessions.waiterId))
      .where(and(eq(tableSessions.tenantId, tenantId), eq(tableSessions.status, "OPEN"))),
    db
      .select({ tableId: tableReservations.tableId, reservedFor: tableReservations.reservedFor, customerName: tableReservations.customerName })
      .from(tableReservations)
      .where(and(eq(tableReservations.tenantId, tenantId), eq(tableReservations.status, "BOOKED"), gte(tableReservations.reservedFor, new Date(now - RESERVATION_GRACE_MS))))
      .orderBy(asc(tableReservations.reservedFor)),
    /* Junção de mesas (migração db:migrate-table-merge): sem a tabela neste ambiente, o quadro abre sem junções. */
    db
      .select({ tableId: tableSessionLinks.tableId, sessionId: tableSessionLinks.sessionId })
      .from(tableSessionLinks)
      .where(eq(tableSessionLinks.tenantId, tenantId))
      .catch((error: unknown) => {
        if (isUndefinedTable(error)) return [];
        throw error;
      }),
  ]);
  // A mais próxima de cada mesa (a lista já vem em ordem de horário).
  const nextBooking = new Map<string, { at: Date; name: string }>();
  for (const b of bookings) if (!nextBooking.has(b.tableId)) nextBooking.set(b.tableId, { at: b.reservedFor, name: b.customerName });

  const sessionIds = sessions.map((s) => s.id);
  const orderRows = sessionIds.length
    ? await db
        .select({ sessionId: orders.tableSessionId, status: orders.status, totalCents: orders.totalCents })
        .from(orders)
        .where(and(eq(orders.tenantId, tenantId), inArray(orders.tableSessionId, sessionIds)))
    : [];

  const bySession = new Map<string, TableBoardSession>();
  for (const s of sessions) {
    const mine = orderRows.filter((o) => o.sessionId === s.id && o.status !== "CANCELED");
    bySession.set(s.id, {
      id: s.id,
      openedAt: s.openedAt.toISOString(),
      guests: s.guests,
      openedBy: s.openedBy,
      waiterId: s.waiterId,
      waiterName: s.waiterName,
      subtotalCents: mine.reduce((sum, o) => sum + o.totalCents, 0),
      ordersCount: mine.length,
      kitchenCount: mine.filter((o) => o.status === "RECEIVED" || o.status === "PREPARING").length,
      readyCount: mine.filter((o) => o.status === "READY_FOR_PICKUP").length,
    });
  }
  const sessionByTable = new Map(sessions.map((s) => [s.tableId, s.id]));
  const labelById = new Map(tables.map((t) => [t.id, t.label]));
  const mainLabelBySession = new Map(sessions.map((s) => [s.id, labelById.get(s.tableId) ?? ""]));
  // Mesa ligada: enxerga a conta da principal (mesma conta, mesmo garçom, mesmo consumo).
  const linkedSession = new Map(links.map((l) => [l.tableId, l.sessionId]));
  const linksBySession = new Map<string, { id: string; label: string }[]>();
  for (const l of links) linksBySession.set(l.sessionId, [...(linksBySession.get(l.sessionId) ?? []), { id: l.tableId, label: labelById.get(l.tableId) ?? "" }]);

  // Mesas juntas são um grupo só: o chamado de qualquer uma aparece na principal (e é limpo junto).
  const tableById = new Map(tables.map((t) => [t.id, t]));
  const groupRequest = (t: (typeof tables)[number], field: "callWaiterAt" | "billRequestedAt"): string | null => {
    const sid = sessionByTable.get(t.id);
    const ids = [t.id, ...(sid ? (linksBySession.get(sid) ?? []).map((l) => l.id) : [])];
    const times = ids.map((id) => tableById.get(id)?.[field]).filter((d): d is Date => !!d);
    return times.length ? new Date(Math.min(...times.map((d) => d.getTime()))).toISOString() : null;
  };

  return tables
    .map((t): TableBoardRow => {
      const sid = sessionByTable.get(t.id) ?? linkedSession.get(t.id);
      const session = sid ? (bySession.get(sid) ?? null) : null;
      return {
        id: t.id,
        label: t.label,
        seats: t.seats,
        area: t.area,
        qrToken: t.qrToken,
        isActive: t.isActive,
        state: deriveTableState({ hasOpenSession: !!session, needsCleaning: t.needsCleaning, nextReservationAt: nextBooking.get(t.id)?.at.toISOString() ?? null }, now),
        callWaiterAt: groupRequest(t, "callWaiterAt"),
        billRequestedAt: groupRequest(t, "billRequestedAt"),
        nextReservationAt: nextBooking.get(t.id)?.at.toISOString() ?? null,
        reservationName: nextBooking.get(t.id)?.name ?? null,
        mergedInto: linkedSession.has(t.id) ? (mainLabelBySession.get(linkedSession.get(t.id)!) ?? null) : null,
        mergedWith: (sid && !linkedSession.has(t.id) ? linksBySession.get(sid) : null) ?? [],
        session,
      };
    })
    .sort((a, b) => (a.area ?? "").localeCompare(b.area ?? "", "pt-BR") || compareTableLabels(a.label, b.label));
}

/* ------------------------------------------------------------------ */
/* Conta (sessão): abrir, ver, mover, fechar, liberar                   */
/* ------------------------------------------------------------------ */

export type OpenSessionInput = {
  tenantId: string;
  tableId: string;
  guests?: number;
  waiterId?: string | null;
  openedBy: "CLIENT" | "WAITER" | "PANEL";
};

/** Abre a conta da mesa; se já houver uma aberta, devolve a existente (a corrida é resolvida pelo índice único). */
export async function openTableSession(
  input: OpenSessionInput,
): Promise<{ ok: true; sessionId: string; created: boolean } | { ok: false; error: string }> {
  const [table] = await db
    .select({ id: diningTables.id, isActive: diningTables.isActive })
    .from(diningTables)
    .where(and(eq(diningTables.id, input.tableId), eq(diningTables.tenantId, input.tenantId)))
    .limit(1);
  if (!table) return { ok: false, error: "Mesa não encontrada." };
  if (!table.isActive) return { ok: false, error: "Esta mesa está desativada." };

  const link = await linkedSessionForTable(input.tenantId, input.tableId);
  if (link) return { ok: false, error: `Esta mesa está junta com a mesa ${link.mainLabel}. Peça pela conta dela ou separe as mesas.` };

  const findOpen = async () => {
    const [row] = await db
      .select({ id: tableSessions.id })
      .from(tableSessions)
      .where(and(eq(tableSessions.tenantId, input.tenantId), eq(tableSessions.tableId, input.tableId), eq(tableSessions.status, "OPEN")))
      .limit(1);
    return row?.id ?? null;
  };
  const existing = await findOpen();
  if (existing) return { ok: true, sessionId: existing, created: false };

  const settings = await loadDineInSettings(input.tenantId);
  try {
    const [row] = await db
      .insert(tableSessions)
      .values({
        tenantId: input.tenantId,
        tableId: input.tableId,
        waiterId: input.waiterId ?? null,
        guests: Math.max(1, input.guests ?? 1),
        serviceFeePct: settings.serviceFeePct,
        openedBy: input.openedBy,
      })
      .returning({ id: tableSessions.id });
    // Mesa ocupada deixa de estar "a limpar" (alguém sentou sem liberar no painel).
    await db.update(diningTables).set({ needsCleaning: false }).where(eq(diningTables.id, input.tableId));
    return { ok: true, sessionId: row.id, created: true };
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const raced = await findOpen();
    if (raced) return { ok: true, sessionId: raced, created: false };
    throw error;
  }
}

export type TableOrderInput = {
  tenantId: string;
  tableId: string;
  items: CartItemInput[];
  notes?: string | null;
  origin: OrderOrigin;
  waiterId?: string | null;
  /** QR em mesa fechada: só abre a conta se a loja permitir (`qrOpensTable`). A equipe sempre pode abrir. */
  mayOpenTable: boolean;
  guests?: number;
  /** Chave da tentativa (ver `lib/use-attempt-key.ts`). */
  idempotencyKey?: string | null;
};

export type TableOrderResult =
  | { ok: true; orderId: string; orderNumber: number; sessionId: string; status: "RECEIVED" | "PREPARING" }
  | { ok: false; error: string };

/**
 * Lança um pedido de salão na conta da mesa (abrindo a conta se preciso). Preço sempre recalculado aqui;
 * nunca vem do cliente. O chamador agenda Saipos e livros (`after`), porque isso depende do contexto da requisição.
 */
/** O pedido que esta tentativa já criou nesta loja (mesma origem), no formato da resposta. */
async function findTableOrderByKey(input: TableOrderInput): Promise<TableOrderResult | null> {
  if (!input.idempotencyKey) return null;
  const [found] = await db
    .select({ id: orders.id, orderNumber: orders.orderNumber, sessionId: orders.tableSessionId, status: orders.status, origin: orders.origin })
    .from(orders)
    .where(and(eq(orders.tenantId, input.tenantId), eq(orders.idempotencyKey, input.idempotencyKey)))
    .limit(1);
  if (!found || found.origin !== input.origin || !found.sessionId) return null;
  return { ok: true, orderId: found.id, orderNumber: found.orderNumber, sessionId: found.sessionId, status: found.status === "RECEIVED" ? "RECEIVED" : "PREPARING" };
}

export async function createTableOrder(input: TableOrderInput): Promise<TableOrderResult> {
  const repeated = await findTableOrderByKey(input);
  if (repeated) return repeated;
  if (await isTenantSuspended(input.tenantId)) return { ok: false, error: SUSPENDED_ORDER_ERROR };

  const [table] = await db
    .select({ id: diningTables.id, label: diningTables.label, isActive: diningTables.isActive })
    .from(diningTables)
    .where(and(eq(diningTables.id, input.tableId), eq(diningTables.tenantId, input.tenantId)))
    .limit(1);
  if (!table || !table.isActive) return { ok: false, error: "Mesa não encontrada." };

  const [settingsRow] = await db
    .select({ autoAcceptOrders: storeSettings.autoAcceptOrders })
    .from(storeSettings)
    .where(eq(storeSettings.tenantId, input.tenantId))
    .limit(1);

  let [open] = await db
    .select({ id: tableSessions.id })
    .from(tableSessions)
    .where(and(eq(tableSessions.tenantId, input.tenantId), eq(tableSessions.tableId, table.id), eq(tableSessions.status, "OPEN")))
    .limit(1);
  if (!open) {
    const link = await linkedSessionForTable(input.tenantId, table.id);
    if (link) open = { id: link.sessionId };
  }
  if (!open) {
    if (!input.mayOpenTable) return { ok: false, error: "Esta mesa ainda não foi aberta. Chame o garçom." };
    const opened = await openTableSession({
      tenantId: input.tenantId,
      tableId: table.id,
      guests: input.guests,
      waiterId: input.waiterId ?? null,
      openedBy: input.origin === "QR" ? "CLIENT" : input.origin === "WAITER" ? "WAITER" : "PANEL",
    });
    if (!opened.ok) return opened;
    open = { id: opened.sessionId };
  }

  const catalog = (await loadCatalog(input.tenantId)).flatMap((c) => c.products);
  const calc = calculateCart({
    items: input.items,
    catalog,
    deliveryType: "DINE_IN",
    deliveryZone: null,
    minOrderCents: 0,
    // Salão paga no fechamento da conta; o meio real é gravado lá.
    paymentMethod: "CASH",
  });
  if (!calc.ok) return { ok: false, error: calc.errors.map((e) => e.message).join(" ") };

  const customerId = await ensureSalonCustomer(input.tenantId);
  const status = settingsRow?.autoAcceptOrders ? ("PREPARING" as const) : ("RECEIVED" as const);
  const notes = tableNote(table.label, input.notes);

  for (let attempt = 0; attempt < 5; attempt++) {
    const [row] = await db.select({ last: max(orders.orderNumber) }).from(orders).where(eq(orders.tenantId, input.tenantId));
    const orderNumber = (row?.last ?? 100) + 1;
    const orderId = crypto.randomUUID();
    try {
      await db.batch([
        db.insert(orders).values({
          id: orderId,
          tenantId: input.tenantId,
          customerId,
          orderNumber,
          status,
          deliveryType: "DINE_IN",
          addressSnapshot: null,
          paymentMethod: "CASH",
          subtotalCents: calc.subtotalCents,
          deliveryFeeCents: 0,
          discountCents: 0,
          totalCents: calc.subtotalCents,
          notes,
          tableSessionId: open.id,
          tableLabel: table.label,
          waiterId: input.waiterId ?? null,
          origin: input.origin,
          idempotencyKey: input.idempotencyKey ?? null,
        }),
        db.insert(orderItems).values(
          calc.lines.map((line) => ({
            tenantId: input.tenantId,
            orderId,
            productId: line.productId,
            productNameSnapshot: line.productName,
            unitPriceCentsSnapshot: line.unitPriceCents,
            quantity: line.quantity,
            addonsSnapshot: line.addons.map((a) => ({
              addon_id: a.addonId,
              name: a.name,
              price_cents: a.price_cents,
              quantity: a.quantity,
            })),
            totalItemCents: line.totalItemCents,
          })),
        ),
      ]);
      await recordTimelineEvent({
        orderId,
        type: "ORDER_CREATED",
        title: "Pedido criado",
        description: `Pedido #${orderNumber} da mesa ${table.label} (${input.origin === "QR" ? "QR" : input.origin === "WAITER" ? "garçom" : "painel"}).`,
        dedupeKey: `${orderId}:created`,
      });
      return { ok: true, orderId, orderNumber, sessionId: open.id, status };
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      /* Chave repetida (duplo envio simultâneo): devolve o que o outro criou. Senão era o número: tenta o próximo. */
      const winner = await findTableOrderByKey(input);
      if (winner) return winner;
    }
  }
  return { ok: false, error: "Não foi possível registrar o pedido. Tente novamente." };
}

export type SessionOrderLine = {
  id: string;
  name: string;
  quantity: number;
  totalCents: number;
  addons: string[];
};

export type SessionOrder = {
  id: string;
  number: number;
  status: string;
  origin: string | null;
  createdAt: string;
  totalCents: number;
  notes: string | null;
  lines: SessionOrderLine[];
};

export type SessionDetail = {
  sessionId: string;
  tableId: string;
  tableLabel: string;
  status: "OPEN" | "CLOSED";
  openedAt: string;
  guests: number;
  waiterName: string | null;
  serviceFeePct: number;
  orders: SessionOrder[];
  bill: Bill;
  /** Cancelamentos (com motivo) e transferências de itens, em ordem. */
  history: SessionHistoryEntry[];
};

/** Conta da mesa com todos os pedidos e itens (para o painel e o app do garçom). */
export async function loadSessionDetail(tenantId: string, sessionId: string): Promise<SessionDetail | null> {
  const [s] = await db
    .select({
      id: tableSessions.id,
      tableId: tableSessions.tableId,
      status: tableSessions.status,
      openedAt: tableSessions.openedAt,
      guests: tableSessions.guests,
      serviceFeePct: tableSessions.serviceFeePct,
      serviceFeeApplied: tableSessions.serviceFeeApplied,
      label: diningTables.label,
      waiterName: waiters.name,
    })
    .from(tableSessions)
    .innerJoin(diningTables, eq(diningTables.id, tableSessions.tableId))
    .leftJoin(waiters, eq(waiters.id, tableSessions.waiterId))
    .where(and(eq(tableSessions.id, sessionId), eq(tableSessions.tenantId, tenantId)))
    .limit(1);
  if (!s) return null;

  const orderRows = await db
    .select({
      id: orders.id,
      number: orders.orderNumber,
      status: orders.status,
      origin: orders.origin,
      createdAt: orders.createdAt,
      totalCents: orders.totalCents,
      notes: orders.notes,
    })
    .from(orders)
    .where(and(eq(orders.tenantId, tenantId), eq(orders.tableSessionId, sessionId)))
    .orderBy(asc(orders.createdAt));

  const ids = orderRows.map((o) => o.id);
  const items = ids.length
    ? await db
        .select({
          id: orderItems.id,
          orderId: orderItems.orderId,
          name: orderItems.productNameSnapshot,
          quantity: orderItems.quantity,
          totalCents: orderItems.totalItemCents,
          addons: orderItems.addonsSnapshot,
        })
        .from(orderItems)
        .where(and(eq(orderItems.tenantId, tenantId), inArray(orderItems.orderId, ids)))
    : [];

  const sessionOrders: SessionOrder[] = orderRows.map((o) => ({
    id: o.id,
    number: o.number,
    status: o.status,
    origin: o.origin,
    createdAt: o.createdAt.toISOString(),
    totalCents: o.totalCents,
    notes: o.notes,
    lines: items
      .filter((i) => i.orderId === o.id)
      .map((i) => ({
        id: i.id,
        name: i.name,
        quantity: i.quantity,
        totalCents: i.totalCents,
        addons: (i.addons ?? []).map((a) => (a.quantity > 1 ? `${a.quantity}x ${a.name}` : a.name)),
      })),
  }));

  const historyRows = await db
    .select()
    .from(tableItemEvents)
    .where(and(eq(tableItemEvents.tenantId, tenantId), or(eq(tableItemEvents.sessionId, sessionId), eq(tableItemEvents.targetSessionId, sessionId))))
    .orderBy(asc(tableItemEvents.createdAt));
  const history: SessionHistoryEntry[] = historyRows.map((r) => ({
    id: r.id,
    kind: r.kind,
    itemName: r.itemName,
    quantity: r.quantity,
    amountCents: r.amountCents,
    reason: r.reason,
    fromLabel: r.fromLabel,
    toLabel: r.toLabel,
    actorName: r.actorName,
    createdAt: r.createdAt.toISOString(),
  }));

  return {
    sessionId: s.id,
    tableId: s.tableId,
    tableLabel: s.label,
    status: s.status,
    openedAt: s.openedAt.toISOString(),
    guests: s.guests,
    waiterName: s.waiterName,
    serviceFeePct: s.serviceFeePct,
    orders: sessionOrders,
    bill: calculateBill(orderRows, { serviceFeePct: s.serviceFeePct, applyServiceFee: s.serviceFeeApplied }),
    history,
  };
}

/** Troca a conta de mesa (cliente mudou de lugar). A mesa de destino precisa estar sem conta aberta. */
export async function moveTableSession(
  tenantId: string,
  sessionId: string,
  toTableId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const [target] = await db
    .select({ id: diningTables.id, label: diningTables.label, isActive: diningTables.isActive })
    .from(diningTables)
    .where(and(eq(diningTables.id, toTableId), eq(diningTables.tenantId, tenantId)))
    .limit(1);
  if (!target || !target.isActive) return { ok: false, error: "Mesa de destino não encontrada." };

  const [session] = await db
    .select({ id: tableSessions.id, tableId: tableSessions.tableId })
    .from(tableSessions)
    .where(and(eq(tableSessions.id, sessionId), eq(tableSessions.tenantId, tenantId), eq(tableSessions.status, "OPEN")))
    .limit(1);
  if (!session) return { ok: false, error: "Conta não encontrada ou já fechada." };
  if (session.tableId === toTableId) return { ok: true };
  const targetLink = await linkedSessionForTable(tenantId, toTableId);
  if (targetLink) return { ok: false, error: `A mesa de destino está junta com a mesa ${targetLink.mainLabel}. Separe-a antes.` };

  try {
    await db.update(tableSessions).set({ tableId: toTableId }).where(eq(tableSessions.id, sessionId));
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, error: "A mesa de destino já tem uma conta aberta." };
    throw error;
  }
  await db.batch([
    db.update(orders).set({ tableLabel: target.label }).where(and(eq(orders.tenantId, tenantId), eq(orders.tableSessionId, sessionId))),
    // A mesa de origem fica a limpar; a de destino ocupada (e sem pendência de chamado antigo).
    db.update(diningTables).set({ needsCleaning: true, callWaiterAt: null, billRequestedAt: null }).where(eq(diningTables.id, session.tableId)),
    db.update(diningTables).set({ needsCleaning: false }).where(eq(diningTables.id, toTableId)),
  ]);
  return { ok: true };
}

export type CloseSessionInput = {
  tenantId: string;
  sessionId: string;
  applyServiceFee: boolean;
  payments: BillPayment[];
  closedBy: string;
  /** Número de pessoas na conta (informativo, para o relatório). */
  guests?: number;
};

export type CloseSessionResult =
  | { ok: true; bill: Bill; changeCents: number; orderIds: string[] }
  | { ok: false; error: string };

/**
 * Fecha a conta: confere pedidos na cozinha e pagamentos, grava os totais, marca os prontos como servidos,
 * grava o meio de pagamento nos pedidos e deixa a mesa "a limpar". O chamador roda `syncOrderBooks` por pedido.
 */
export async function closeTableSession(input: CloseSessionInput): Promise<CloseSessionResult> {
  const [session] = await db
    .select()
    .from(tableSessions)
    .where(and(eq(tableSessions.id, input.sessionId), eq(tableSessions.tenantId, input.tenantId)))
    .limit(1);
  if (!session) return { ok: false, error: "Conta não encontrada." };
  if (session.status !== "OPEN") return { ok: false, error: "Esta conta já foi fechada." };

  const sessionOrders = await db
    .select({ id: orders.id, status: orders.status, totalCents: orders.totalCents })
    .from(orders)
    .where(and(eq(orders.tenantId, input.tenantId), eq(orders.tableSessionId, input.sessionId)));

  const inKitchen = sessionOrders.filter((o) => o.status === "RECEIVED" || o.status === "PREPARING").length;
  if (inKitchen > 0) {
    return {
      ok: false,
      error: `Ainda há ${inKitchen} pedido(s) na cozinha. Aguarde ficarem prontos ou cancele-os antes de fechar a conta.`,
    };
  }

  const applyFee = input.applyServiceFee && session.serviceFeePct > 0;
  const bill = calculateBill(sessionOrders, { serviceFeePct: session.serviceFeePct, applyServiceFee: applyFee });

  const payments = input.payments.filter((p) => p.amountCents > 0);
  if (bill.totalCents > 0) {
    const check = checkPayments(bill.totalCents, payments);
    if (!check.ok) return { ok: false, error: check.reason };
  }

  const now = new Date();
  const closed = await db
    .update(tableSessions)
    .set({
      status: "CLOSED",
      closedAt: now,
      closedBy: input.closedBy,
      serviceFeeApplied: applyFee,
      subtotalCents: bill.subtotalCents,
      serviceFeeCents: bill.serviceFeeCents,
      totalCents: bill.totalCents,
      guests: Math.max(1, input.guests ?? session.guests),
      payments: payments as TableSessionPayment[],
    })
    .where(and(eq(tableSessions.id, input.sessionId), eq(tableSessions.status, "OPEN")))
    .returning({ id: tableSessions.id });
  if (closed.length === 0) return { ok: false, error: "Esta conta já foi fechada." };

  // Meio de pagamento predominante (por valor) vira o do pedido, para o razão estimar a taxa certa.
  const byMethod = new Map<string, number>();
  for (const p of payments) byMethod.set(p.method, (byMethod.get(p.method) ?? 0) + p.amountCents);
  const predominant = [...byMethod.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] as BillPayment["method"] | undefined;

  const valid = sessionOrders.filter((o) => o.status !== "CANCELED");
  const linkedIds = (await db.select({ tableId: tableSessionLinks.tableId }).from(tableSessionLinks).where(and(eq(tableSessionLinks.tenantId, input.tenantId), eq(tableSessionLinks.sessionId, input.sessionId)))).map((l) => l.tableId);
  const statements = [
    db
      .update(orders)
      .set({ status: "DELIVERED", updatedAt: now })
      .where(and(eq(orders.tenantId, input.tenantId), eq(orders.tableSessionId, input.sessionId), eq(orders.status, "READY_FOR_PICKUP"))),
    ...(predominant
      ? [
          db
            .update(orders)
            .set({ paymentMethod: predominant })
            .where(and(eq(orders.tenantId, input.tenantId), eq(orders.tableSessionId, input.sessionId), sql`${orders.status} <> 'CANCELED'`)),
        ]
      : []),
    db
      .update(diningTables)
      .set({ needsCleaning: true, callWaiterAt: null, billRequestedAt: null })
      .where(inArray(diningTables.id, [session.tableId, ...linkedIds])),
    db.delete(tableSessionLinks).where(eq(tableSessionLinks.sessionId, input.sessionId)),
  ] as const;
  await db.batch(statements as unknown as Parameters<typeof db.batch>[0]);

  const paid = payments.reduce((s, p) => s + p.amountCents, 0);
  return { ok: true, bill, changeCents: Math.max(0, paid - bill.totalCents), orderIds: valid.map((o) => o.id) };
}

/** Libera a mesa depois da limpeza. Não mexe em mesa com conta aberta. */
export async function releaseTable(tenantId: string, tableId: string): Promise<boolean> {
  const updated = await db
    .update(diningTables)
    .set({ needsCleaning: false })
    .where(
      and(
        eq(diningTables.id, tableId),
        eq(diningTables.tenantId, tenantId),
        sql`not exists (select 1 from table_sessions s where s.table_id = ${diningTables.id} and s.status = 'OPEN')`,
      ),
    )
    .returning({ id: diningTables.id });
  return updated.length > 0;
}

/** Atende o chamado do cliente ("Chamar garçom" / "Pedir a conta"). */
export async function clearTableRequests(tenantId: string, tableId: string): Promise<void> {
  // Limpa a mesa e, se ela faz parte de um grupo (mesas juntas), todas as do grupo.
  const ids = new Set([tableId]);
  const [own] = await db
    .select({ id: tableSessions.id, tableId: tableSessions.tableId })
    .from(tableSessions)
    .where(and(eq(tableSessions.tenantId, tenantId), eq(tableSessions.tableId, tableId), eq(tableSessions.status, "OPEN")))
    .limit(1);
  const link = own ? null : await linkedSessionForTable(tenantId, tableId);
  const sessionId = own?.id ?? link?.sessionId;
  if (sessionId) {
    const [main] = await db.select({ tableId: tableSessions.tableId }).from(tableSessions).where(and(eq(tableSessions.tenantId, tenantId), eq(tableSessions.id, sessionId))).limit(1);
    if (main) ids.add(main.tableId);
    for (const l of await db.select({ tableId: tableSessionLinks.tableId }).from(tableSessionLinks).where(and(eq(tableSessionLinks.tenantId, tenantId), eq(tableSessionLinks.sessionId, sessionId)))) ids.add(l.tableId);
  }
  await db
    .update(diningTables)
    .set({ callWaiterAt: null, billRequestedAt: null })
    .where(and(inArray(diningTables.id, [...ids]), eq(diningTables.tenantId, tenantId)));
}

/** Atribui (ou tira) o garçom responsável pela conta aberta. */
export async function assignSessionWaiter(tenantId: string, sessionId: string, waiterId: string | null): Promise<boolean> {
  if (waiterId) {
    const [w] = await db
      .select({ id: waiters.id })
      .from(waiters)
      .where(and(eq(waiters.id, waiterId), eq(waiters.tenantId, tenantId), eq(waiters.isActive, true)))
      .limit(1);
    if (!w) return false;
  }
  const updated = await db
    .update(tableSessions)
    .set({ waiterId })
    .where(and(eq(tableSessions.id, sessionId), eq(tableSessions.tenantId, tenantId), eq(tableSessions.status, "OPEN")))
    .returning({ id: tableSessions.id });
  return updated.length > 0;
}

/* ------------------------------------------------------------------ */
/* QR público                                                          */
/* ------------------------------------------------------------------ */

export type QrTable = {
  id: string;
  tenantId: string;
  label: string;
  isActive: boolean;
  hasOpenSession: boolean;
};

/** Resolve a mesa pelo token do QR (o token é o único segredo; nunca devolve dados de outros clientes). */
export async function findTableByQrToken(token: string): Promise<QrTable | null> {
  if (!/^[0-9a-f]{36}$/.test(token)) return null;
  const [row] = await db
    .select({
      id: diningTables.id,
      tenantId: diningTables.tenantId,
      label: diningTables.label,
      isActive: diningTables.isActive,
    })
    .from(diningTables)
    .where(eq(diningTables.qrToken, token))
    .limit(1);
  if (!row) return null;
  const [open] = await db
    .select({ id: tableSessions.id })
    .from(tableSessions)
    .where(and(eq(tableSessions.tenantId, row.tenantId), eq(tableSessions.tableId, row.id), eq(tableSessions.status, "OPEN")))
    .limit(1);
  const link = open ? null : await linkedSessionForTable(row.tenantId, row.id);
  return { ...row, hasOpenSession: !!open || !!link };
}

/** O cliente pediu o garçom ou a conta pelo QR. Só vale com conta aberta (evita trote em mesa vazia). */
export async function requestFromTable(table: QrTable, kind: "CALL" | "BILL"): Promise<boolean> {
  if (!table.hasOpenSession) return false;
  const now = new Date();
  await db
    .update(diningTables)
    .set(kind === "CALL" ? { callWaiterAt: now } : { billRequestedAt: now })
    .where(and(eq(diningTables.id, table.id), eq(diningTables.tenantId, table.tenantId)));
  return true;
}

/** Quantos pedidos do QR essa mesa já recebeu nos últimos minutos (freio simples contra spam). */
export async function recentQrOrdersCount(tenantId: string, tableId: string, minutes: number): Promise<number> {
  const rows = await db
    .select({ id: orders.id })
    .from(orders)
    .innerJoin(tableSessions, eq(tableSessions.id, orders.tableSessionId))
    .where(
      and(
        eq(orders.tenantId, tenantId),
        eq(tableSessions.tableId, tableId),
        eq(orders.origin, "QR"),
        sql`${orders.createdAt} > now() - make_interval(mins => ${minutes})`,
      ),
    );
  return rows.length;
}

/** Última conta fechada de uma mesa (para o painel mostrar "fechada às ..."). */
export async function lastClosedSession(tenantId: string, tableId: string) {
  const [row] = await db
    .select({ id: tableSessions.id, closedAt: tableSessions.closedAt, totalCents: tableSessions.totalCents })
    .from(tableSessions)
    .where(and(eq(tableSessions.tenantId, tenantId), eq(tableSessions.tableId, tableId), eq(tableSessions.status, "CLOSED")))
    .orderBy(desc(tableSessions.closedAt))
    .limit(1);
  return row ?? null;
}

/* ------------------------------------------------------------------ */
/* Junção de mesas                                                     */
/* ------------------------------------------------------------------ */

/** A mesa está ligada à conta de outra? Devolve a conta e o nome da mesa principal. */
export async function linkedSessionForTable(tenantId: string, tableId: string): Promise<{ sessionId: string; mainLabel: string } | null> {
  const [row] = await db
    .select({ sessionId: tableSessionLinks.sessionId, mainLabel: diningTables.label })
    .from(tableSessionLinks)
    .innerJoin(tableSessions, eq(tableSessions.id, tableSessionLinks.sessionId))
    .innerJoin(diningTables, eq(diningTables.id, tableSessions.tableId))
    .where(and(eq(tableSessionLinks.tenantId, tenantId), eq(tableSessionLinks.tableId, tableId), eq(tableSessions.status, "OPEN")))
    .limit(1);
  return row ?? null;
}

/** Quantas mesas extras uma conta pode juntar (o salão inteiro não cabe numa festa). */
export const MAX_MERGED_TABLES = 10;

/**
 * Junta mesas livres à conta aberta (festa, grupo grande): a conta, o garçom e a cozinha continuam os mesmos; os pedidos
 * feitos de qualquer mesa do grupo entram na mesma conta. Só mesas ativas, sem conta aberta e sem outra junção.
 */
export async function mergeTables(
  tenantId: string,
  sessionId: string,
  tableIds: string[],
): Promise<{ ok: true; merged: number } | { ok: false; error: string }> {
  const ids = [...new Set(tableIds)];
  if (ids.length === 0) return { ok: false, error: "Escolha ao menos uma mesa." };

  const [session] = await db
    .select({ id: tableSessions.id, tableId: tableSessions.tableId })
    .from(tableSessions)
    .where(and(eq(tableSessions.id, sessionId), eq(tableSessions.tenantId, tenantId), eq(tableSessions.status, "OPEN")))
    .limit(1);
  if (!session) return { ok: false, error: "Conta não encontrada ou já fechada." };
  if (ids.includes(session.tableId)) return { ok: false, error: "A mesa principal já faz parte da conta." };

  const current = await db.select({ id: tableSessionLinks.id }).from(tableSessionLinks).where(and(eq(tableSessionLinks.tenantId, tenantId), eq(tableSessionLinks.sessionId, sessionId)));
  if (current.length + ids.length > MAX_MERGED_TABLES) return { ok: false, error: `Uma conta junta no máximo ${MAX_MERGED_TABLES} mesas extras.` };

  const found = await db
    .select({ id: diningTables.id, label: diningTables.label, isActive: diningTables.isActive })
    .from(diningTables)
    .where(and(eq(diningTables.tenantId, tenantId), inArray(diningTables.id, ids)));
  if (found.length !== ids.length) return { ok: false, error: "Mesa não encontrada." };
  const inactive = found.find((t) => !t.isActive);
  if (inactive) return { ok: false, error: `A mesa ${inactive.label} está desativada.` };

  const busy = await db
    .select({ label: diningTables.label })
    .from(tableSessions)
    .innerJoin(diningTables, eq(diningTables.id, tableSessions.tableId))
    .where(and(eq(tableSessions.tenantId, tenantId), eq(tableSessions.status, "OPEN"), inArray(tableSessions.tableId, ids)));
  if (busy.length > 0) return { ok: false, error: `A mesa ${busy[0].label} já tem uma conta aberta.` };

  try {
    await db.insert(tableSessionLinks).values(ids.map((tableId) => ({ tenantId, sessionId, tableId })));
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, error: "Uma das mesas já está junta a outra conta." };
    throw error;
  }
  // Mesa que estava "a limpar" entra no grupo já em uso.
  await db.update(diningTables).set({ needsCleaning: false }).where(inArray(diningTables.id, ids));
  return { ok: true, merged: ids.length };
}

/** Separa uma mesa do grupo (antes de fechar a conta). A mesa volta a ficar livre. */
export async function unmergeTable(tenantId: string, sessionId: string, tableId: string): Promise<boolean> {
  const done = await db
    .delete(tableSessionLinks)
    .where(and(eq(tableSessionLinks.tenantId, tenantId), eq(tableSessionLinks.sessionId, sessionId), eq(tableSessionLinks.tableId, tableId)))
    .returning({ id: tableSessionLinks.id });
  return done.length > 0;
}

/**
 * Define o garçom INICIAL da conta, só se ela ainda não tem um (atômico: dois garçons juntos, só um ganha). A partir daí
 * qualquer garçom atende a mesa normalmente; este só é quem recebe o crédito da venda.
 */
export async function takeSession(tenantId: string, sessionId: string, waiterId: string): Promise<boolean> {
  const done = await db
    .update(tableSessions)
    .set({ waiterId })
    .where(and(eq(tableSessions.id, sessionId), eq(tableSessions.tenantId, tenantId), eq(tableSessions.status, "OPEN"), sql`${tableSessions.waiterId} is null`))
    .returning({ id: tableSessions.id });
  return done.length > 0;
}

/**
 * Pedido de conta (cliente pelo QR ou garçom). Mantém o horário do PRIMEIRO pedido e diz se este foi o primeiro do grupo
 * de mesas (só ele dispara a impressão automática da conferência: cliques repetidos não imprimem de novo).
 */
export async function requestBillOnce(
  tenantId: string,
  tableId: string,
): Promise<{ ok: false } | { ok: true; firstTime: boolean; sessionId: string }> {
  const [own] = await db
    .select({ id: tableSessions.id, tableId: tableSessions.tableId })
    .from(tableSessions)
    .where(and(eq(tableSessions.tenantId, tenantId), eq(tableSessions.tableId, tableId), eq(tableSessions.status, "OPEN")))
    .limit(1);
  const link = own ? null : await linkedSessionForTable(tenantId, tableId);
  const sessionId = own?.id ?? link?.sessionId;
  if (!sessionId) return { ok: false };

  const [main] = await db.select({ tableId: tableSessions.tableId }).from(tableSessions).where(and(eq(tableSessions.tenantId, tenantId), eq(tableSessions.id, sessionId))).limit(1);
  const linked = await db.select({ tableId: tableSessionLinks.tableId }).from(tableSessionLinks).where(and(eq(tableSessionLinks.tenantId, tenantId), eq(tableSessionLinks.sessionId, sessionId)));
  const groupIds = [main?.tableId ?? tableId, ...linked.map((l) => l.tableId)];
  const asked = await db
    .select({ id: diningTables.id })
    .from(diningTables)
    .where(and(eq(diningTables.tenantId, tenantId), inArray(diningTables.id, groupIds), sql`${diningTables.billRequestedAt} is not null`));

  await db
    .update(diningTables)
    .set({ billRequestedAt: new Date() })
    .where(and(eq(diningTables.id, tableId), eq(diningTables.tenantId, tenantId), isNull(diningTables.billRequestedAt)));
  return { ok: true, firstTime: asked.length === 0, sessionId };
}

export type TableCall = { tableId: string; label: string; call: boolean; bill: boolean; at: string };

/** Mesas com chamado ativo ("Chamar garçom" / "Pedir a conta"), para o aviso no painel de Pedidos. */
export async function loadTableCalls(tenantId: string): Promise<TableCall[]> {
  const rows = await db
    .select({ id: diningTables.id, label: diningTables.label, callAt: diningTables.callWaiterAt, billAt: diningTables.billRequestedAt })
    .from(diningTables)
    .where(and(eq(diningTables.tenantId, tenantId), or(isNotNull(diningTables.callWaiterAt), isNotNull(diningTables.billRequestedAt))));
  return rows
    .map((r) => {
      const times = [r.callAt, r.billAt].filter((d): d is Date => !!d).map((d) => d.getTime());
      return { tableId: r.id, label: r.label, call: !!r.callAt, bill: !!r.billAt, at: new Date(Math.max(...times)).toISOString() };
    })
    .sort((a, b) => a.at.localeCompare(b.at));
}
