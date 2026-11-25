import { and, eq, inArray, sql } from "drizzle-orm";

import { computeOrderTax, resolveTaxSettings, splitOrderRevenue, type TaxSettings } from "@/core/tax/das";
import { db } from "@/infra/db";
import { orderItems, tenantTaxSettings } from "@/infra/db/schema";

/** Configuração tributária do tenant. `configured` = o dono já salvou (senão vale a alíquota global antiga). */
export async function loadTaxConfig(tenantId: string): Promise<{ settings: TaxSettings; configured: boolean }> {
  const [row] = await db.select().from(tenantTaxSettings).where(eq(tenantTaxSettings.tenantId, tenantId)).limit(1);
  if (!row) return { settings: resolveTaxSettings(null), configured: false };
  return { settings: resolveTaxSettings(row), configured: true };
}

export async function saveTaxSettings(tenantId: string, settings: TaxSettings): Promise<void> {
  const values = {
    taxRegime: settings.taxRegime,
    cnaePrincipal: settings.cnaePrincipal,
    rbt12Cents: settings.rbt12Cents,
    effectiveDasRateBps: settings.effectiveDasRateBps,
    enableRtcTransition: settings.enableRtcTransition,
    csosnDefault: settings.csosnDefault,
    ncmDefault: settings.ncmDefault,
    monophasicProductIds: settings.monophasicProductIds,
  };
  await db
    .insert(tenantTaxSettings)
    .values({ tenantId, ...values })
    .onConflictDoUpdate({ target: tenantTaxSettings.tenantId, set: { ...values, updatedAt: new Date() } });
}

/** Soma (bruta) dos itens de produtos monofásicos/ST de cada pedido. */
export async function loadMonophasicSubtotals(
  tenantId: string,
  orderIds: readonly string[],
  monophasicProductIds: readonly string[],
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (orderIds.length === 0 || monophasicProductIds.length === 0) return map;
  const rows = await db
    .select({
      orderId: orderItems.orderId,
      total: sql<number>`coalesce(sum(${orderItems.unitPriceCentsSnapshot} * ${orderItems.quantity}), 0)`.mapWith(Number),
    })
    .from(orderItems)
    .where(
      and(
        eq(orderItems.tenantId, tenantId),
        inArray(orderItems.orderId, [...orderIds]),
        inArray(orderItems.productId, [...monophasicProductIds]),
      ),
    )
    .groupBy(orderItems.orderId);
  for (const r of rows) map.set(r.orderId, r.total);
  return map;
}

type TaxableOrder = { id: string; subtotalCents: number; deliveryFeeCents: number; discountCents: number };

/**
 * Provisão de imposto (2.03) de cada pedido pela parametrização do tenant, segregando produtos monofásicos/ST.
 * Sem configuração salva devolve mapa vazio: o razão mantém a alíquota global antiga.
 */
export async function planTaxProvisions(tenantId: string, orders: readonly TaxableOrder[]): Promise<Map<string, number>> {
  const { settings, configured } = await loadTaxConfig(tenantId);
  const out = new Map<string, number>();
  if (!configured || orders.length === 0) return out;
  const mono = await loadMonophasicSubtotals(tenantId, orders.map((o) => o.id), settings.monophasicProductIds);
  for (const o of orders) {
    const revenue = splitOrderRevenue({ ...o, monophasicSubtotalCents: mono.get(o.id) ?? 0 });
    out.set(o.id, computeOrderTax(settings, revenue).provisionCents);
  }
  return out;
}
