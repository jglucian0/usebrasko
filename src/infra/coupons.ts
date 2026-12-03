import { and, asc, desc, eq, gt, inArray, isNull, ne, notInArray, or, sql } from "drizzle-orm";

import type { CartCoupon } from "@/core/cart/calculate-cart";
import { couponScheduleError } from "@/core/coupons/rules";
import { db } from "@/infra/db";
import { coupons, orders, products } from "@/infra/db/schema";

/** Nomes dos produtos de cupons de item grátis (para mensagens). */
async function freeProductNames(tenantId: string, ids: (string | null)[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((id): id is string => !!id))];
  if (unique.length === 0) return new Map();
  const rows = await db.select({ id: products.id, name: products.name }).from(products).where(and(eq(products.tenantId, tenantId), inArray(products.id, unique)));
  return new Map(rows.map((r) => [r.id, r.name]));
}

export type CouponLookup =
  | { ok: true; couponId: string; coupon: CartCoupon }
  | { ok: false; error: string };

export const normalizeCouponCode = (code: string): string => code.trim().toUpperCase().replace(/\s+/g, "");

/** Quantos pedidos NÃO cancelados seguram cada cupom (pagos ou ainda pendentes). */
export async function liveClaimCounts(tenantId: string, couponIds: string[]): Promise<Map<string, number>> {
  if (couponIds.length === 0) return new Map();
  const rows = await db
    .select({ couponId: orders.couponId, n: sql<number>`count(*)::int` })
    .from(orders)
    .where(and(eq(orders.tenantId, tenantId), inArray(orders.couponId, couponIds), ne(orders.status, "CANCELED")))
    .groupBy(orders.couponId);
  return new Map(rows.filter((r) => r.couponId).map((r) => [r.couponId as string, r.n]));
}

/**
 * Trava anti-corrida, chamada DEPOIS de gravar o pedido: entre os pedidos vivos do cupom, em ordem
 * determinística (criação, id), este só vale se couber no limite global e no do cliente. Dois pedidos
 * simultâneos enxergam um ao outro, e exatamente os que passam do limite perdem o cupom.
 */
export async function isCouponClaimWithinLimit(orderId: string): Promise<boolean> {
  const [order] = await db
    .select({ tenantId: orders.tenantId, couponId: orders.couponId, customerId: orders.customerId, createdAt: orders.createdAt })
    .from(orders)
    .where(eq(orders.id, orderId))
    .limit(1);
  if (!order?.couponId) return true;
  const [coupon] = await db.select().from(coupons).where(and(eq(coupons.id, order.couponId), eq(coupons.tenantId, order.tenantId))).limit(1);
  if (!coupon) return true;

  const live = await db
    .select({ id: orders.id, customerId: orders.customerId })
    .from(orders)
    .where(and(eq(orders.tenantId, order.tenantId), eq(orders.couponId, coupon.id), ne(orders.status, "CANCELED")))
    .orderBy(asc(orders.createdAt), asc(orders.id));
  return claimWithinLimit(
    live,
    orderId,
    order.customerId,
    coupon.maxUses,
    coupon.firstOrderOnly ? 1 : coupon.maxUsesPerCustomer,
  );
}

/** Regra pura: a posição do pedido na fila de pedidos vivos precisa caber nos limites. */
export function claimWithinLimit(
  liveOrdered: { id: string; customerId: string }[],
  orderId: string,
  customerId: string,
  maxUses: number | null,
  maxPerCustomer: number | null,
): boolean {
  const index = liveOrdered.findIndex((o) => o.id === orderId);
  if (index < 0) return true;
  if (maxUses != null && index >= maxUses) return false;
  if (maxPerCustomer != null) {
    const mine = liveOrdered.slice(0, index).filter((o) => o.customerId === customerId).length;
    if (mine >= maxPerCustomer) return false;
  }
  return true;
}

/**
 * Valida o cupom para um cliente: existe, ativo, dentro da validade, com usos disponíveis e,
 * se for pessoal (campanha), do próprio cliente. O desconto em si é calculado por calculateCart.
 */
/** `customerId` null = cliente ainda sem conta (Cardápio Rápido): só vale cupom público, e as regras por histórico passam. */
export async function lookupCoupon(tenantId: string, rawCode: string, customerId: string | null): Promise<CouponLookup> {
  const code = normalizeCouponCode(rawCode);
  if (!code) return { ok: false, error: "Informe o código do cupom." };

  const [row] = await db
    .select()
    .from(coupons)
    .where(and(eq(coupons.tenantId, tenantId), eq(coupons.code, code)))
    .limit(1);

  // Mesma mensagem para "não existe" e "é de outra pessoa": não revela cupons alheios.
  if (!row || (row.customerId && row.customerId !== customerId)) return { ok: false, error: "Cupom inválido." };
  if (!row.isActive) return { ok: false, error: "Este cupom não está mais disponível." };
  if (row.expiresAt && row.expiresAt.getTime() <= Date.now()) return { ok: false, error: "Este cupom expirou." };
  if (row.maxUses != null) {
    /* Pedido pendente também segura o cupom: senão N pedidos "aguardando pagamento" usam o mesmo cupom de uso único. */
    const live = (await liveClaimCounts(tenantId, [row.id])).get(row.id) ?? 0;
    if (Math.max(row.usedCount, live) >= row.maxUses) return { ok: false, error: "Este cupom já foi utilizado." };
  }

  const scheduleError = couponScheduleError({
    weekdays: row.validWeekdays,
    fromMinute: row.validFromMinute,
    toMinute: row.validToMinute,
  });
  if (scheduleError) return { ok: false, error: scheduleError };

  if (row.firstOrderOnly && customerId) {
    // Pedido "de verdade": pagamento pendente ou cancelado não conta como já ter pedido.
    const [previous] = await db
      .select({ id: orders.id })
      .from(orders)
      .where(
        and(
          eq(orders.tenantId, tenantId),
          eq(orders.customerId, customerId),
          or(
            notInArray(orders.status, ["AWAITING_PAYMENT", "CANCELED"]),
            and(eq(orders.status, "AWAITING_PAYMENT"), eq(orders.couponId, row.id)),
          ),
        ),
      )
      .limit(1);
    if (previous) return { ok: false, error: "Este cupom vale só para o primeiro pedido." };
  }

  if (row.maxUsesPerCustomer != null && customerId) {
    const [used] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(orders)
      .where(and(eq(orders.tenantId, tenantId), eq(orders.couponId, row.id), eq(orders.customerId, customerId), ne(orders.status, "CANCELED")));
    if ((used?.n ?? 0) >= row.maxUsesPerCustomer) return { ok: false, error: "Você já usou este cupom o máximo de vezes." };
  }

  const names = await freeProductNames(tenantId, [row.freeProductId]);
  return {
    ok: true,
    couponId: row.id,
    coupon: {
      code: row.code,
      type: row.type,
      value: row.value,
      minOrderCents: row.minOrderCents,
      maxDiscountPercent: row.maxDiscountPercent,
      freeProductId: row.freeProductId,
      freeProductName: row.freeProductId ? (names.get(row.freeProductId) ?? null) : null,
      freeShipping: row.freeShipping,
    },
  };
}

/**
 * Consome o cupom do pedido (pagamento confirmado): conta o uso e, ao atingir o limite, desativa o cupom.
 * Idempotente: `coupon_consumed_at` garante que webhook + resposta síncrona não consumam duas vezes.
 */
export async function consumeOrderCoupon(orderId: string): Promise<boolean> {
  const [claimed] = await db
    .update(orders)
    .set({ couponConsumedAt: new Date() })
    .where(and(eq(orders.id, orderId), isNull(orders.couponConsumedAt), sql`${orders.couponId} is not null`))
    .returning({ couponId: orders.couponId });
  if (!claimed?.couponId) return false;

  await db
    .update(coupons)
    .set({
      usedCount: sql`${coupons.usedCount} + 1`,
      isActive: sql`case when ${coupons.maxUses} is not null and ${coupons.usedCount} + 1 >= ${coupons.maxUses} then false else ${coupons.isActive} end`,
    })
    .where(eq(coupons.id, claimed.couponId));
  return true;
}

/**
 * Cupons pessoais (campanha ou milhas) ainda utilizáveis pelo cliente. Quem escolhe qual vale é o cálculo
 * do pedido (priceCart): sempre UM só, o de maior desconto, nunca somando.
 */
export async function findPersonalCoupons(tenantId: string, customerId: string): Promise<Extract<CouponLookup, { ok: true }>[]> {
  const now = new Date();
  const rows = await db
    .select()
    .from(coupons)
    .where(
      and(
        eq(coupons.tenantId, tenantId),
        eq(coupons.customerId, customerId),
        eq(coupons.isActive, true),
        or(isNull(coupons.expiresAt), gt(coupons.expiresAt, now)),
        or(isNull(coupons.maxUses), sql`${coupons.usedCount} < ${coupons.maxUses}`),
      ),
    )
    .orderBy(desc(coupons.createdAt));
  const held = await liveClaimCounts(tenantId, rows.map((r) => r.id));
  const free = rows.filter((r) => r.maxUses == null || (held.get(r.id) ?? 0) < r.maxUses);
  const names = await freeProductNames(tenantId, free.map((r) => r.freeProductId));
  return free.map((row) => ({
    ok: true as const,
    couponId: row.id,
    coupon: {
      code: row.code,
      type: row.type,
      value: row.value,
      minOrderCents: row.minOrderCents,
      maxDiscountPercent: row.maxDiscountPercent,
      freeProductId: row.freeProductId,
      freeProductName: row.freeProductId ? (names.get(row.freeProductId) ?? null) : null,
      freeShipping: row.freeShipping,
    },
  }));
}
