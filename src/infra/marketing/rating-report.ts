import { and, desc, eq, gte, isNotNull, sql } from "drizzle-orm";

import { db } from "@/infra/db";
import { customers, orders } from "@/infra/db/schema";

const DAY_MS = 24 * 60 * 60 * 1000;

export type RatingReport = {
  days: number;
  /** Pedidos em que a nota foi pedida e quantos responderam. */
  requested: number;
  answered: number;
  /** Média (1–5) e quantas notas de cada valor: índice 0 = nota 1 … índice 4 = nota 5. */
  average: number | null;
  distribution: [number, number, number, number, number];
  /** Notas baixas recentes (1–3), para a equipe agir. */
  lowRated: { orderNumber: number; rating: number; customerName: string; ratedAt: string }[];
};

/** Avaliações pós-entrega dos últimos `days` dias (nota 1–5 respondida no WhatsApp). */
export async function getRatingReport(tenantId: string, days = 30): Promise<RatingReport> {
  const since = new Date(Date.now() - days * DAY_MS);

  const [requested] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(orders)
    .where(and(eq(orders.tenantId, tenantId), isNotNull(orders.ratingRequestedAt), gte(orders.ratingRequestedAt, since)));

  const rows = await db
    .select({ rating: orders.rating, n: sql<number>`count(*)::int` })
    .from(orders)
    .where(and(eq(orders.tenantId, tenantId), isNotNull(orders.rating), gte(orders.ratedAt, since)))
    .groupBy(orders.rating);

  const distribution: RatingReport["distribution"] = [0, 0, 0, 0, 0];
  for (const r of rows) if (r.rating && r.rating >= 1 && r.rating <= 5) distribution[r.rating - 1] = r.n;
  const answered = distribution.reduce((a, b) => a + b, 0);
  const sum = distribution.reduce((acc, n, i) => acc + n * (i + 1), 0);

  const low = await db
    .select({ orderNumber: orders.orderNumber, rating: orders.rating, ratedAt: orders.ratedAt, customerName: customers.name })
    .from(orders)
    .innerJoin(customers, eq(customers.id, orders.customerId))
    .where(and(eq(orders.tenantId, tenantId), isNotNull(orders.rating), gte(orders.ratedAt, since), sql`${orders.rating} <= 3`))
    .orderBy(desc(orders.ratedAt))
    .limit(8);

  return {
    days,
    requested: requested?.n ?? 0,
    answered,
    average: answered > 0 ? Math.round((sum / answered) * 10) / 10 : null,
    distribution,
    lowRated: low.map((r) => ({
      orderNumber: r.orderNumber,
      rating: r.rating ?? 0,
      customerName: r.customerName.trim().split(/\s+/)[0] || "Cliente",
      ratedAt: (r.ratedAt ?? new Date()).toISOString(),
    })),
  };
}
