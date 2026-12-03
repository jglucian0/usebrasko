import { and, asc, desc, eq, gte, inArray, lt, or, sql } from "drizzle-orm";

import { findLowStock, type StockLevel } from "@/core/inventory/cmv";
import {
  buildCancelReversal,
  computeOrderConsumption,
  type RecipeBook,
  type RecipeEntry,
} from "@/core/inventory/recipe-consumption";
import { MAX_COMPONENT_DEPTH } from "@/core/inventory/recipe-graph";
import { costCents } from "@/core/inventory/weighted-average";
import { db } from "@/infra/db";
import { ingredients, orderItems, orders, productRecipes, stockMovements, type StockMovementType } from "@/infra/db/schema";
import { monthRange } from "@/infra/finance/ledger";

export type IngredientRow = typeof ingredients.$inferSelect;

export async function loadIngredients(tenantId: string): Promise<IngredientRow[]> {
  return db.select().from(ingredients).where(eq(ingredients.tenantId, tenantId)).orderBy(asc(ingredients.name));
}

/** Insumos no mínimo ou abaixo (alerta de estoque mínimo). */
export async function loadLowStock(tenantId: string) {
  const rows = await db
    .select({
      id: ingredients.id,
      name: ingredients.name,
      baseUnit: ingredients.baseUnit,
      currentStockBaseQty: ingredients.currentStockBaseQty,
      minStockBaseQty: ingredients.minStockBaseQty,
      active: ingredients.active,
    })
    .from(ingredients)
    .where(and(eq(ingredients.tenantId, tenantId), eq(ingredients.active, true), sql`${ingredients.minStockBaseQty} > 0`));
  return findLowStock<StockLevel>(rows);
}

export type NewMovement = {
  ingredientId: string;
  type: StockMovementType;
  /** Com sinal: entrada positiva, saída negativa. */
  qtyBaseUnit: number;
  unitCostMicro: number;
  totalCostCents: number;
  sourceType: string;
  sourceId: string;
};

/**
 * Grava movimentos e atualiza o saldo na MESMA instrução SQL (CTE): só o que entrou de fato no Kardex mexe no
 * saldo, então repetir o mesmo `(origem, insumo)` nunca baixa duas vezes, nem com duas requisições simultâneas.
 * Devolve quantos insumos tiveram o saldo alterado.
 */
export async function applyMovements(tenantId: string, rows: readonly NewMovement[]): Promise<number> {
  if (rows.length === 0) return 0;
  const values = sql.join(
    rows.map(
      (r) =>
        sql`(${tenantId}::uuid, ${r.ingredientId}::uuid, ${r.type}, ${r.qtyBaseUnit}::int, ${r.unitCostMicro}::bigint, ${r.totalCostCents}::int, ${r.sourceType}, ${r.sourceId})`,
    ),
    sql`, `,
  );
  const result = await db.execute(sql`
    with ins as (
      insert into stock_movements (tenant_id, ingredient_id, type, qty_base_unit, unit_cost_micro, total_cost_cents, source_type, source_id)
      values ${values}
      on conflict (tenant_id, source_type, source_id, ingredient_id) do nothing
      returning ingredient_id, qty_base_unit
    )
    update ingredients i
       set current_stock_base_qty = i.current_stock_base_qty + s.delta
      from (select ingredient_id, sum(qty_base_unit)::int as delta from ins group by ingredient_id) s
     where i.id = s.ingredient_id and i.tenant_id = ${tenantId}::uuid
    returning i.id`);
  return (result as unknown as { rows: unknown[] }).rows.length;
}

/* ------------------------------------------------------------------ */
/* Pedido -> baixa por ficha técnica                                   */
/* ------------------------------------------------------------------ */

async function loadRecipeBook(tenantId: string, productIds: string[], addonIds: string[]): Promise<RecipeBook> {
  const products = new Map<string, RecipeEntry[]>();
  const addons = new Map<string, RecipeEntry[]>();
  const loadedProducts = new Set<string>();
  let wantProducts = productIds;
  let wantAddons = addonIds;

  // Combos usam a ficha de outros produtos: carrega nível por nível até não haver componente novo.
  for (let depth = 0; depth <= MAX_COMPONENT_DEPTH + 1; depth++) {
    const pids = [...new Set(wantProducts)].filter((id) => !loadedProducts.has(id));
    if (pids.length === 0 && wantAddons.length === 0) break;
    const conditions = [
      pids.length > 0 ? inArray(productRecipes.productId, pids) : undefined,
      wantAddons.length > 0 ? inArray(productRecipes.addonId, wantAddons) : undefined,
    ].filter((c) => c !== undefined);
    pids.forEach((id) => loadedProducts.add(id));
    wantAddons = [];
    wantProducts = [];

    const rows = await db
      .select()
      .from(productRecipes)
      .where(and(eq(productRecipes.tenantId, tenantId), or(...conditions)));
    for (const r of rows) {
      let entry: RecipeEntry;
      if (r.componentProductId) {
        entry = { componentProductId: r.componentProductId, qty: r.netQtyBaseUnit };
        wantProducts.push(r.componentProductId);
      } else if (r.ingredientId) {
        entry = { ingredientId: r.ingredientId, netQty: r.netQtyBaseUnit, wasteFactor: Number(r.wasteFactor) };
      } else continue;
      const target = r.productId ? products : addons;
      const key = r.productId ?? r.addonId;
      if (key) target.set(key, [...(target.get(key) ?? []), entry]);
    }
  }
  return { products, addons };
}

/** O que o pedido consome HOJE pelas fichas técnicas dos itens que ele tem agora (sem baixar nada). */
async function currentConsumptionLines(tenantId: string, orderId: string) {
  const items = await db
    .select({ productId: orderItems.productId, quantity: orderItems.quantity, addons: orderItems.addonsSnapshot })
    .from(orderItems)
    .where(and(eq(orderItems.tenantId, tenantId), eq(orderItems.orderId, orderId)));
  const input = items.map((i) => ({
    productId: i.productId,
    quantity: i.quantity,
    addons: i.addons.map((a) => ({ addonId: a.addon_id, quantity: a.quantity })),
  }));

  const productIds = [...new Set(input.flatMap((i) => (i.productId ? [i.productId] : [])))];
  const addonIds = [...new Set(input.flatMap((i) => i.addons.flatMap((a) => (a.addonId ? [a.addonId] : []))))];
  const book = await loadRecipeBook(tenantId, productIds, addonIds);
  if (book.products.size === 0 && book.addons.size === 0) return [];

  const used = [...new Set([...book.products.values(), ...book.addons.values()].flatMap((lines) => lines.flatMap((l) => ("ingredientId" in l ? [l.ingredientId] : []))))];
  const costRows = await db
    .select({ id: ingredients.id, avg: ingredients.averageCostMicro })
    .from(ingredients)
    .where(and(eq(ingredients.tenantId, tenantId), inArray(ingredients.id, used)));
  const costs = new Map(costRows.map((r) => [r.id, r.avg]));

  return computeOrderConsumption(input, book, costs).lines;
}

/** Baixa o estoque pelas fichas técnicas dos itens (e adicionais) do pedido. Idempotente por pedido+insumo. */
async function consumeOrderRecipeStock(tenantId: string, orderId: string): Promise<void> {
  const lines = await currentConsumptionLines(tenantId, orderId);
  await applyMovements(
    tenantId,
    lines.map((l) => ({
      ingredientId: l.ingredientId,
      type: "ORDER_OUT" as const,
      qtyBaseUnit: -l.qty,
      unitCostMicro: l.unitCostMicro,
      totalCostCents: l.costCents,
      sourceType: "ORDER",
      sourceId: orderId,
    })),
  );
}

/** Movimentos do pedido: a baixa original (`ORDER`) e os ajustes de edição de itens (`ORDER_ADJUST`, `<pedido>:<evento>`). */
async function orderMovements(tenantId: string, orderId: string) {
  return db
    .select({
      ingredientId: stockMovements.ingredientId,
      type: stockMovements.type,
      sourceType: stockMovements.sourceType,
      qtyBaseUnit: stockMovements.qtyBaseUnit,
      unitCostMicro: stockMovements.unitCostMicro,
      totalCostCents: stockMovements.totalCostCents,
    })
    .from(stockMovements)
    .where(
      and(
        eq(stockMovements.tenantId, tenantId),
        or(
          and(eq(stockMovements.sourceType, "ORDER"), eq(stockMovements.sourceId, orderId)),
          and(eq(stockMovements.sourceType, "ORDER_ADJUST"), sql`${stockMovements.sourceId} like ${orderId + ":%"}`),
        ),
      ),
    );
}

/** Cancelamento: devolve ao estoque exatamente o que o pedido ainda tem baixado (baixa original menos os ajustes). */
async function restoreOrderRecipeStock(tenantId: string, orderId: string): Promise<void> {
  const rows = await orderMovements(tenantId, orderId);
  const net = new Map<string, { qty: number; cost: number; unitCostMicro: number }>();
  for (const r of rows) {
    const cur = net.get(r.ingredientId) ?? { qty: 0, cost: 0, unitCostMicro: r.unitCostMicro };
    cur.qty += r.qtyBaseUnit; // saída negativa, devolução positiva
    cur.cost += r.type === "ORDER_OUT" ? r.totalCostCents : -r.totalCostCents;
    net.set(r.ingredientId, cur);
  }
  const reversal = [...net.entries()]
    .filter(([, v]) => v.qty < 0)
    .map(([ingredientId, v]) => ({
      ingredientId,
      type: "ORDER_CANCEL_IN" as const,
      qtyBaseUnit: -v.qty,
      unitCostMicro: v.unitCostMicro,
      totalCostCents: Math.max(0, v.cost),
      sourceType: "ORDER_CANCEL",
      sourceId: orderId,
    }));
  await applyMovements(tenantId, reversal);
}

/**
 * O pedido mudou depois de baixar o estoque (item cancelado ou transferido): acerta a diferença entre o que ele consome
 * agora e o que já foi baixado, com movimentos de ajuste (`ORDER_ADJUST`, um por evento). Pedido que ainda não baixou
 * nada não precisa de ajuste: a primeira baixa já lê os itens atuais. Nunca lança erro.
 */
export async function rematerializeOrderStock(orderId: string): Promise<void> {
  try {
    const [order] = await db.select({ tenantId: orders.tenantId, status: orders.status }).from(orders).where(eq(orders.id, orderId)).limit(1);
    if (!order || order.status === "CANCELED") return;
    const rows = await orderMovements(order.tenantId, orderId);
    if (!rows.some((r) => r.sourceType === "ORDER")) return;

    const consumed = new Map<string, { qty: number; unitCostMicro: number }>();
    for (const r of rows) {
      const cur = consumed.get(r.ingredientId) ?? { qty: 0, unitCostMicro: r.unitCostMicro };
      cur.qty += -r.qtyBaseUnit;
      consumed.set(r.ingredientId, cur);
    }
    const desired = new Map((await currentConsumptionLines(order.tenantId, orderId)).map((l) => [l.ingredientId, l]));

    const eventId = crypto.randomUUID();
    const movements: NewMovement[] = [];
    for (const ingredientId of new Set([...consumed.keys(), ...desired.keys()])) {
      const have = consumed.get(ingredientId)?.qty ?? 0;
      const want = desired.get(ingredientId)?.qty ?? 0;
      const delta = want - have;
      if (delta === 0) continue;
      const unitCostMicro = delta > 0 ? (desired.get(ingredientId)?.unitCostMicro ?? 0) : (consumed.get(ingredientId)?.unitCostMicro ?? 0);
      movements.push({
        ingredientId,
        type: delta > 0 ? "ORDER_OUT" : "ORDER_CANCEL_IN",
        qtyBaseUnit: -delta, // consumir mais = saída (negativo); consumir menos = devolução (positivo)
        unitCostMicro,
        totalCostCents: costCents(Math.abs(delta), unitCostMicro),
        sourceType: "ORDER_ADJUST",
        sourceId: `${orderId}:${eventId}`,
      });
    }
    await applyMovements(order.tenantId, movements);
  } catch (error) {
    console.error("[inventory] falha ao ajustar o estoque do pedido editado:", error instanceof Error ? error.message : "erro");
  }
}

/**
 * Hook de pedido (roda em `after()`): pedido pago/aceito baixa o estoque; cancelado devolve. Idempotente e
 * nunca lança erro. Pedido sem ficha técnica não mexe em nada.
 */
export async function syncOrderStock(orderId: string): Promise<void> {
  try {
    const [order] = await db.select({ tenantId: orders.tenantId, status: orders.status }).from(orders).where(eq(orders.id, orderId)).limit(1);
    if (!order) return;
    if (order.status === "CANCELED") await restoreOrderRecipeStock(order.tenantId, orderId);
    else if (order.status !== "AWAITING_PAYMENT") await consumeOrderRecipeStock(order.tenantId, orderId);
  } catch (error) {
    console.error("[inventory] falha na baixa de estoque do pedido:", error instanceof Error ? error.message : "erro");
  }
}

/* ------------------------------------------------------------------ */
/* Consultas e ajustes                                                 */
/* ------------------------------------------------------------------ */

/** CMV teórico do mês: baixas por ficha menos estornos de cancelamento (custo no momento da venda). */
export async function loadTheoreticalCmvCents(tenantId: string, month: string): Promise<number> {
  const { from, to } = monthRange(month);
  const [row] = await db
    .select({
      total: sql<number>`coalesce(sum(case when ${stockMovements.type} = 'ORDER_OUT' then ${stockMovements.totalCostCents} when ${stockMovements.type} = 'ORDER_CANCEL_IN' then -${stockMovements.totalCostCents} else 0 end), 0)`.mapWith(Number),
    })
    .from(stockMovements)
    .where(and(eq(stockMovements.tenantId, tenantId), gte(stockMovements.createdAt, from), lt(stockMovements.createdAt, to)));
  return Math.max(0, row?.total ?? 0);
}

/** Valor do estoque hoje (saldo × custo médio de cada insumo ativo). */
export async function loadStockValueCents(tenantId: string): Promise<number> {
  const rows = await loadIngredients(tenantId);
  return rows.reduce((sum, r) => sum + costCents(Math.max(0, r.currentStockBaseQty), r.averageCostMicro), 0);
}

export type MovementView = {
  id: string;
  ingredientName: string;
  baseUnit: string;
  type: StockMovementType;
  qtyBaseUnit: number;
  totalCostCents: number;
  sourceType: string;
  createdAt: string;
};

export async function loadRecentMovements(tenantId: string, limit = 100): Promise<MovementView[]> {
  const rows = await db
    .select({
      id: stockMovements.id,
      ingredientName: ingredients.name,
      baseUnit: ingredients.baseUnit,
      type: stockMovements.type,
      qtyBaseUnit: stockMovements.qtyBaseUnit,
      totalCostCents: stockMovements.totalCostCents,
      sourceType: stockMovements.sourceType,
      createdAt: stockMovements.createdAt,
    })
    .from(stockMovements)
    .innerJoin(ingredients, eq(ingredients.id, stockMovements.ingredientId))
    .where(eq(stockMovements.tenantId, tenantId))
    .orderBy(desc(stockMovements.createdAt))
    .limit(limit);
  return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
}
