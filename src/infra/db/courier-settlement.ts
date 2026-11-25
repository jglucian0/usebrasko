import { and, asc, desc, eq, gte, inArray, isNotNull, isNull } from "drizzle-orm";

import { calculateSettlement, type Settlement, type SettlementEntry } from "@/core/courier/settlement";
import { groupSettlementBatches, type SettlementBatch } from "@/core/courier/settlement-history";
import { db } from "@/infra/db";
import { startOfStoreDay } from "@/infra/db/admin-orders";
import { couriers, orders } from "@/infra/db/schema";
import { recordCourierPayouts } from "@/infra/finance/ledger";

const DAY_MS = 86_400_000;
const dayKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

export type CourierDay = { day: string; settlement: Settlement; settled: boolean; lines: SettlementEntry[] };
export type CourierSettlementView = {
  today: Settlement;
  /** Últimos 7 dias (do mais recente), cada um com o status de acerto. */
  history: CourierDay[];
  /** O que ainda não foi acertado com a loja (qualquer data). */
  pending: Settlement;
  /** Pedidos do pendente (extrato expansível). */
  pendingLines: SettlementEntry[];
  /** Entregas de hoje (acertadas ou não). */
  todayLines: SettlementEntry[];
  /** Quantas das pendentes são de dias anteriores a hoje. */
  pendingBeforeToday: number;
};

const toLine = (r: { orderNumber: number; deliveryFeeCents: number; totalCents: number; paymentMethod: SettlementEntry["paymentMethod"]; updatedAt: Date; settledAt: Date | null }): SettlementEntry => ({
  orderNumber: r.orderNumber,
  feeCents: r.deliveryFeeCents,
  totalCents: r.totalCents,
  paymentMethod: r.paymentMethod,
  at: r.updatedAt.toISOString(),
  settled: r.settledAt !== null,
});

const deliveredCols = {
  id: orders.id,
  orderNumber: orders.orderNumber,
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
    lines: list.map(toLine),
  }));
  const pendingRows = rows.filter((r) => r.settledAt === null);
  return {
    today: calculateSettlement(byDay.get(todayKey) ?? []),
    history,
    pending: calculateSettlement(pendingRows),
    pendingLines: pendingRows.map(toLine),
    todayLines: (byDay.get(todayKey) ?? []).map(toLine),
    pendingBeforeToday: pendingRows.filter((r) => dayKey(r.updatedAt) !== todayKey).length,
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
  // Razão financeiro: o repasse (taxa de entrega) de cada entrega acertada vira custo em 4.02 (idempotente).
  await recordCourierPayouts(tenantId, done.map((d) => d.id));
  return done.length;
}

/** Fechamentos já acertados dos últimos 60 dias (agrupados por entregador + instante do acerto). */
export async function loadSettlementHistory(tenantId: string): Promise<SettlementBatch[]> {
  const rows = await db
    .select({
      courierId: orders.courierId,
      courierName: couriers.name,
      settledAt: orders.courierSettledAt,
      orderNumber: orders.orderNumber,
      feeCents: orders.deliveryFeeCents,
      totalCents: orders.totalCents,
    })
    .from(orders)
    .innerJoin(couriers, eq(couriers.id, orders.courierId))
    .where(
      and(
        eq(orders.tenantId, tenantId),
        eq(orders.status, "DELIVERED"),
        isNotNull(orders.courierSettledAt),
        gte(orders.courierSettledAt, new Date(startOfStoreDay().getTime() - 60 * DAY_MS)),
      ),
    )
    .orderBy(desc(orders.courierSettledAt))
    .limit(1000);

  return groupSettlementBatches(
    rows.flatMap((r) =>
      r.courierId && r.settledAt
        ? [{ courierId: r.courierId, courierName: r.courierName, settledAt: r.settledAt, orderNumber: r.orderNumber, feeCents: r.feeCents, totalCents: r.totalCents }]
        : [],
    ),
  );
}
