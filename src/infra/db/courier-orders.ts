import { createHash } from "node:crypto";

import { and, asc, count, eq, gte, isNull, or } from "drizzle-orm";

import { db } from "@/infra/db";
import { loadAdminOrders, startOfStoreDay } from "@/infra/db/admin-orders";
import { couriers, orders } from "@/infra/db/schema";
import { toCourierOrder, type CourierOrderView } from "@/lib/courier-order";

export type CourierBoard = {
  orders: CourierOrderView[];
  /** Entregas concluídas hoje por este entregador. */
  deliveredToday: number;
  /** Assinatura da fila: o app a devolve na próxima consulta e, se nada mudou, o servidor nem monta a lista. */
  signature: string;
};

/** Entregas que o entregador enxerga: as disponíveis (de ninguém) e as dele, ainda em rota. */
function visibleWhere(tenantId: string, courierId: string) {
  return and(
    eq(orders.tenantId, tenantId),
    eq(orders.deliveryType, "DELIVERY"),
    eq(orders.status, "OUT_FOR_DELIVERY"),
    or(isNull(orders.courierId), eq(orders.courierId, courierId)),
  );
}

async function candidates(tenantId: string, courierId: string) {
  return db
    .select({ id: orders.id, updatedAt: orders.updatedAt, courierId: orders.courierId })
    .from(orders)
    .where(visibleWhere(tenantId, courierId))
    .orderBy(asc(orders.updatedAt))
    .limit(40);
}

const signatureOf = (rows: { id: string; updatedAt: Date; courierId: string | null }[]) =>
  createHash("sha1")
    .update(rows.map((r) => `${r.id}:${r.updatedAt.getTime()}:${r.courierId ?? "-"}`).join("|"))
    .digest("hex")
    .slice(0, 16);

/**
 * Fila do entregador. Com `knownSignature` igual à de agora devolve null (nada mudou): é a consulta de todo ciclo do
 * app, só uma leitura leve. A lista completa (endereço, itens, pagamento) só é montada quando algo mudou.
 */
export async function loadCourierBoard(tenantId: string, courierId: string, knownSignature?: string | null): Promise<CourierBoard | null> {
  const rows = await candidates(tenantId, courierId);
  const signature = signatureOf(rows);
  if (knownSignature && knownSignature === signature) return null;

  const [views, [delivered]] = await Promise.all([
    rows.length > 0 ? loadAdminOrders(tenantId, { ids: rows.map((r) => r.id) }) : Promise.resolve([]),
    db
      .select({ n: count() })
      .from(orders)
      .where(and(eq(orders.tenantId, tenantId), eq(orders.courierId, courierId), eq(orders.status, "DELIVERED"), gte(orders.updatedAt, startOfStoreDay()))),
  ]);

  const byId = new Map(views.map((v) => [v.id, v]));
  const list = rows.flatMap((r) => {
    const view = byId.get(r.id);
    return view ? [toCourierOrder(view, courierId)] : [];
  });
  // As do entregador primeiro (já em rota com ele); depois as disponíveis, da mais antiga para a mais nova.
  list.sort((a, b) => Number(b.mine) - Number(a.mine) || a.readySince.localeCompare(b.readySince));
  return { orders: list, deliveredToday: delivered?.n ?? 0, signature };
}

/** Estado do turno do entregador (uma leitura pontual ao abrir o app). */
export async function loadCourierShift(tenantId: string, courierId: string): Promise<boolean> {
  const [row] = await db
    .select({ isOnline: couriers.isOnline })
    .from(couriers)
    .where(and(eq(couriers.id, courierId), eq(couriers.tenantId, tenantId)))
    .limit(1);
  return row?.isOnline ?? false;
}
