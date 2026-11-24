import { and, asc, desc, eq, gte, inArray, isNull } from "drizzle-orm";

import { calculateSettlement, type Settlement } from "@/core/courier/settlement";
import { db } from "@/infra/db";
import { startOfStoreDay } from "@/infra/db/admin-orders";
import { couriers, orders } from "@/infra/db/schema";

const DAY_MS = 86_400_000;
const dayKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

export type CourierDay = { day: string; settlement: Settlement; settled: boolean };
export type CourierSettlementView = {
  today: Settlement;
  /** Últimos 7 dias (do mais recente), cada um com o status de acerto. */
  history: CourierDay[];
  /** O que ainda não foi acertado com a loja (qualquer data). */
  pending: Settlement;
};

const deliveredCols = {
  id: orders.id,
  updatedAt: orders.updatedAt,
  totalCents: orders.totalCents,
  deliveryFeeCents: orders.deliveryFeeCents,
  paymentMethod: orders.paymentMethod,
  settledAt: orders.courierSettledAt,
};

/** Resumo do entregador: hoje, últimos 7 dias e o pendente de acerto. */
export async function loadCourierSettlement(tenantId: string, courierId: string): Promise<CourierSettlementView> {
  const since = new Date(startOfStoreDay().getTime() - 6 * DAY_MS);
  const rows = await db
    .select(deliveredCols)
    .from(orders)
    .where(and(eq(orders.tenantId, tenantId), eq(orders.courierId, courierId), eq(orders.status, "DELIVERED")))
    .orderBy(desc(orders.updatedAt))
    .limit(500);

  const todayKey = dayKey(new Date());
  const byDay = new Map<string, typeof rows>();
  for (const r of rows) {
    if (r.updatedAt < since) continue;
    const k = dayKey(r.updatedAt);
    byDay.set(k, [...(byDay.get(k) ?? []), r]);
  }
  const history = [...byDay.entries()].map(([day, list]) => ({
    day,
    settlement: calculateSettlement(list),
    settled: list.every((r) => r.settledAt !== null),
  }));
  return {
    today: calculateSettlement(byDay.get(todayKey) ?? []),
    history,
    pending: calculateSettlement(rows.filter((r) => r.settledAt === null)),
  };
}

export type AdminCourierSettlement = {
  courierId: string;
  name: string;
  isOnline: boolean;
  pending: Settlement;
  today: Settlement;
  /** Quantas entregas pendentes de acerto. */
  pendingOrders: number;
};

/** Visão do painel: por entregador, o que está pendente de acerto e o de hoje. */
export async function loadAdminCourierSettlements(tenantId: string): Promise<AdminCourierSettlement[]> {
  const list = await db
    .select({ id: couriers.id, name: couriers.name, isOnline: couriers.isOnline })
    .from(couriers)
    .where(and(eq(couriers.tenantId, tenantId), eq(couriers.isActive, true)))
    .orderBy(asc(couriers.name));
  if (list.length === 0) return [];

  const rows = await db
    .select({ ...deliveredCols, courierId: orders.courierId })
    .from(orders)
    .where(
      and(
        eq(orders.tenantId, tenantId),
        eq(orders.status, "DELIVERED"),
        inArray(orders.courierId, list.map((c) => c.id)),
        gte(orders.updatedAt, new Date(startOfStoreDay().getTime() - 30 * DAY_MS)),
      ),
    );
  const todayStart = startOfStoreDay();
  return list.map((c) => {
    const mine = rows.filter((r) => r.courierId === c.id);
    const pending = mine.filter((r) => r.settledAt === null);
    return {
      courierId: c.id,
      name: c.name,
      isOnline: c.isOnline,
      pending: calculateSettlement(pending),
      today: calculateSettlement(mine.filter((r) => r.updatedAt >= todayStart)),
      pendingOrders: pending.length,
    };
  });
}

/** Marca como acertadas todas as entregas concluídas do entregador ainda pendentes. */
export async function settleCourierOrders(tenantId: string, courierId: string): Promise<number> {
  const done = await db
    .update(orders)
    .set({ courierSettledAt: new Date() })
    .where(and(eq(orders.tenantId, tenantId), eq(orders.courierId, courierId), eq(orders.status, "DELIVERED"), isNull(orders.courierSettledAt)))
    .returning({ id: orders.id });
  return done.length;
}
