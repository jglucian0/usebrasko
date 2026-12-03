import { and, asc, desc, eq, inArray, max, or } from "drizzle-orm";

import { storeDate } from "@/core/finance/ledger-rules";
import { orderTotalsFromItems, planTransfer, validateCancelReason, type SessionHistoryEntry } from "@/core/tables/item-ops";
import { tableNote } from "@/core/tables/salon-customer";
import { db } from "@/infra/db";
import { isUniqueViolation } from "@/infra/db/errors";
import { diningTables, orderItems, orders, tableItemEvents, tableSessions } from "@/infra/db/schema";
import { assertPeriodsOpen } from "@/infra/finance/closing";
import { ensureSalonCustomer } from "@/infra/tables/tables";

/* ------------------------------------------------------------------ */
/* Cancelar item (motivo obrigatório)                                  */
/* ------------------------------------------------------------------ */

export type CancelItemResult = { ok: true; orderId: string; orderCanceled: boolean } | { ok: false; error: string };

/**
 * Tira um item de um pedido de uma conta ABERTA (inclusive se já foi para a cozinha). Exige motivo (mín. 5 caracteres) e
 * registra quem cancelou e quando no histórico da conta. O pedido é recalculado; se ficar sem itens vira cancelado.
 * Quem chama agenda o acerto de razão e estoque (`resyncOrderBooksAfterEdit`) depois da resposta.
 */
export async function cancelOrderItem(input: { tenantId: string; itemId: string; reason: unknown; actorName: string }): Promise<CancelItemResult> {
  const checked = validateCancelReason(input.reason);
  if (!checked.ok) return checked;

  const [row] = await db
    .select({
      item: orderItems,
      orderId: orders.id,
      orderStatus: orders.status,
      orderNumber: orders.orderNumber,
      createdAt: orders.createdAt,
      sessionId: orders.tableSessionId,
      sessionStatus: tableSessions.status,
      tableLabel: orders.tableLabel,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .leftJoin(tableSessions, eq(tableSessions.id, orders.tableSessionId))
    .where(and(eq(orderItems.id, input.itemId), eq(orderItems.tenantId, input.tenantId), eq(orders.tenantId, input.tenantId), eq(orders.deliveryType, "DINE_IN")))
    .limit(1);
  if (!row || !row.sessionId) return { ok: false, error: "Item não encontrado." };
  if (row.sessionStatus !== "OPEN") return { ok: false, error: "A conta já foi fechada: não dá para cancelar itens dela." };
  if (row.orderStatus === "CANCELED") return { ok: false, error: "Este pedido já foi cancelado." };

  const period = await assertPeriodsOpen(input.tenantId, [storeDate(row.createdAt), storeDate(new Date())]);
  if (!period.ok) return { ok: false, error: period.error };

  const siblings = await db.select({ id: orderItems.id, totalItemCents: orderItems.totalItemCents }).from(orderItems).where(and(eq(orderItems.tenantId, input.tenantId), eq(orderItems.orderId, row.orderId)));
  const remaining = siblings.filter((i) => i.id !== row.item.id);
  const totals = orderTotalsFromItems(remaining);
  const emptied = remaining.length === 0;
  const now = new Date();

  await db.batch([
    db.insert(tableItemEvents).values({
      tenantId: input.tenantId,
      sessionId: row.sessionId,
      orderId: row.orderId,
      kind: "ITEM_CANCELED",
      itemName: row.item.productNameSnapshot,
      quantity: row.item.quantity,
      amountCents: row.item.totalItemCents,
      reason: checked.reason,
      fromLabel: row.tableLabel,
      actorName: input.actorName,
    }),
    db.delete(orderItems).where(and(eq(orderItems.id, row.item.id), eq(orderItems.tenantId, input.tenantId))),
    db
      .update(orders)
      .set({ subtotalCents: totals.subtotalCents, totalCents: totals.totalCents, ...(emptied ? { status: "CANCELED" as const } : {}), updatedAt: now })
      .where(and(eq(orders.id, row.orderId), eq(orders.tenantId, input.tenantId))),
  ]);
  return { ok: true, orderId: row.orderId, orderCanceled: emptied };
}

/* ------------------------------------------------------------------ */
/* Transferir itens entre mesas                                        */
/* ------------------------------------------------------------------ */

export type TransferResult =
  | { ok: true; sourceOrderIds: string[]; newOrderIds: string[] }
  | { ok: false; error: string };

/**
 * Passa itens de uma conta aberta para outra conta ABERTA. Cada pedido de origem gera UM pedido novo na conta de destino
 * (mesmo status, sem reimprimir comanda e sem reenviar ao Saipos: o item já foi feito). Os dois lados são recalculados;
 * pedido de origem que fica sem itens vira cancelado. Quem chama agenda o acerto de razão/estoque dos pedidos de origem
 * e a sincronização dos pedidos novos.
 */
export async function transferItems(input: { tenantId: string; itemIds: string[]; toSessionId: string; actorName: string }): Promise<TransferResult> {
  const ids = [...new Set(input.itemIds)];
  if (ids.length === 0) return { ok: false, error: "Escolha ao menos um item." };

  const [target] = await db
    .select({ id: tableSessions.id, status: tableSessions.status, label: diningTables.label })
    .from(tableSessions)
    .innerJoin(diningTables, eq(diningTables.id, tableSessions.tableId))
    .where(and(eq(tableSessions.id, input.toSessionId), eq(tableSessions.tenantId, input.tenantId)))
    .limit(1);
  if (!target) return { ok: false, error: "Mesa de destino não encontrada." };
  if (target.status !== "OPEN") return { ok: false, error: "A mesa de destino não tem conta aberta." };

  const moving = await db
    .select({
      item: orderItems,
      orderId: orders.id,
      orderNumber: orders.orderNumber,
      orderStatus: orders.status,
      createdAt: orders.createdAt,
      origin: orders.origin,
      waiterId: orders.waiterId,
      sessionId: orders.tableSessionId,
      sessionStatus: tableSessions.status,
      tableLabel: orders.tableLabel,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .leftJoin(tableSessions, eq(tableSessions.id, orders.tableSessionId))
    .where(and(inArray(orderItems.id, ids), eq(orderItems.tenantId, input.tenantId), eq(orders.tenantId, input.tenantId), eq(orders.deliveryType, "DINE_IN")));
  if (moving.length !== ids.length) return { ok: false, error: "Item não encontrado." };
  if (moving.some((m) => m.sessionStatus !== "OPEN" || m.orderStatus === "CANCELED")) return { ok: false, error: "Só dá para transferir itens de contas abertas." };
  if (moving.some((m) => m.sessionId === target.id)) return { ok: false, error: "Os itens já estão nesta conta." };

  const period = await assertPeriodsOpen(input.tenantId, [...moving.map((m) => storeDate(m.createdAt)), storeDate(new Date())]);
  if (!period.ok) return { ok: false, error: period.error };

  const sourceOrderIds = [...new Set(moving.map((m) => m.orderId))];
  const allItems = await db.select({ id: orderItems.id, orderId: orderItems.orderId, totalItemCents: orderItems.totalItemCents }).from(orderItems).where(and(eq(orderItems.tenantId, input.tenantId), inArray(orderItems.orderId, sourceOrderIds)));
  const plan = planTransfer(
    moving.map((m) => ({ id: m.item.id, orderId: m.orderId, totalItemCents: m.item.totalItemCents })),
    new Map(sourceOrderIds.map((id) => [id, allItems.filter((i) => i.orderId === id)])),
  );

  const customerId = await ensureSalonCustomer(input.tenantId);
  const now = new Date();

  for (let attempt = 0; attempt < 5; attempt++) {
    const [row] = await db.select({ last: max(orders.orderNumber) }).from(orders).where(eq(orders.tenantId, input.tenantId));
    let nextNumber = (row?.last ?? 100) + 1;
    const newOrderIds: string[] = [];
    const statements = [];

    for (const group of plan.groups) {
      const source = moving.find((m) => m.orderId === group.orderId)!;
      const newId = crypto.randomUUID();
      newOrderIds.push(newId);
      const remaining = allItems.filter((i) => i.orderId === group.orderId && !group.itemIds.includes(i.id));
      const remainingTotals = orderTotalsFromItems(remaining);

      statements.push(
        db.insert(orders).values({
          id: newId,
          tenantId: input.tenantId,
          customerId,
          orderNumber: nextNumber++,
          status: source.orderStatus,
          deliveryType: "DINE_IN",
          addressSnapshot: null,
          paymentMethod: "CASH",
          subtotalCents: group.movedCents,
          deliveryFeeCents: 0,
          discountCents: 0,
          totalCents: group.movedCents,
          notes: tableNote(target.label, `Transferido da mesa ${source.tableLabel ?? "?"} (pedido #${source.orderNumber})`),
          tableSessionId: target.id,
          tableLabel: target.label,
          waiterId: source.waiterId,
          origin: source.origin,
          // O item já foi feito: sem nova comanda e sem reenvio ao PDV.
          printedAt: now,
          printReason: "TRANSFER",
          saiposSyncStatus: "DISABLED",
        }),
        db.update(orderItems).set({ orderId: newId }).where(and(inArray(orderItems.id, group.itemIds), eq(orderItems.tenantId, input.tenantId))),
        db
          .update(orders)
          .set({ subtotalCents: remainingTotals.subtotalCents, totalCents: remainingTotals.totalCents, ...(group.emptiesSource ? { status: "CANCELED" as const } : {}), updatedAt: now })
          .where(and(eq(orders.id, group.orderId), eq(orders.tenantId, input.tenantId))),
      );
    }
    for (const m of moving) {
      statements.push(
        db.insert(tableItemEvents).values({
          tenantId: input.tenantId,
          sessionId: m.sessionId!,
          targetSessionId: target.id,
          orderId: m.orderId,
          kind: "ITEM_TRANSFERRED",
          itemName: m.item.productNameSnapshot,
          quantity: m.item.quantity,
          amountCents: m.item.totalItemCents,
          fromLabel: m.tableLabel,
          toLabel: target.label,
          actorName: input.actorName,
        }),
      );
    }

    try {
      await db.batch(statements as unknown as Parameters<typeof db.batch>[0]);
      return { ok: true, sourceOrderIds, newOrderIds };
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
  }
  return { ok: false, error: "Não foi possível transferir agora. Tente novamente." };
}

/* ------------------------------------------------------------------ */
/* Histórico da conta                                                  */
/* ------------------------------------------------------------------ */

/** Cancelamentos e transferências da conta (as transferências aparecem na conta de origem e na de destino). */
export async function loadSessionHistory(tenantId: string, sessionId: string): Promise<SessionHistoryEntry[]> {
  const rows = await db
    .select()
    .from(tableItemEvents)
    .where(and(eq(tableItemEvents.tenantId, tenantId), or(eq(tableItemEvents.sessionId, sessionId), eq(tableItemEvents.targetSessionId, sessionId))))
    .orderBy(asc(tableItemEvents.createdAt));
  return rows.map((r) => ({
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
}

/** Últimos cancelamentos da loja (para o dono auditar). */
export async function loadRecentItemCancellations(tenantId: string, limit = 50) {
  return db.select().from(tableItemEvents).where(and(eq(tableItemEvents.tenantId, tenantId), eq(tableItemEvents.kind, "ITEM_CANCELED"))).orderBy(desc(tableItemEvents.createdAt)).limit(limit);
}
