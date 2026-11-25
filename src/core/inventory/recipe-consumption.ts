/**
 * Baixa de estoque por ficha técnica. Regra pura: recebe os itens do pedido, as fichas e o custo médio
 * atual e devolve o que baixar (inteiro na unidade base) e o CMV teórico exato do pedido.
 */
import { MAX_COMPONENT_DEPTH } from "./recipe-graph";
import { costCents } from "./weighted-average";

export type RecipeLine = {
  ingredientId: string;
  /** Quantidade líquida na receita, na unidade base do insumo. */
  netQty: number;
  /** Fator de correção/cocção: 1,25 = 20% de perda (bruto = líquido × fator). */
  wasteFactor: number;
};

/** Outro produto usado como componente (combo = 2 lanches + refri): vale a ficha desse produto, `qty` vezes. */
export type ComponentLine = { componentProductId: string; qty: number };
export type RecipeEntry = RecipeLine | ComponentLine;

export type RecipeBook = {
  products: ReadonlyMap<string, readonly RecipeEntry[]>;
  addons: ReadonlyMap<string, readonly RecipeEntry[]>;
};

export type OrderItemInput = {
  productId: string | null;
  quantity: number;
  addons: { addonId?: string; quantity: number }[];
};

export type ConsumptionLine = { ingredientId: string; qty: number; unitCostMicro: number; costCents: number };
export type OrderConsumption = { lines: ConsumptionLine[]; theoreticalCmvCents: number };

/** Arredonda o acumulado (1 vez por insumo) sem deixar o ruído de float (363,00000000000006) virar 364. */
const settle = (value: number) => Math.round(Number(value.toFixed(6)));

export function computeOrderConsumption(
  items: readonly OrderItemInput[],
  book: RecipeBook,
  avgCostMicro: ReadonlyMap<string, number>,
): OrderConsumption {
  const raw = new Map<string, number>();
  /** `path` = produtos já abertos nesta cadeia: protege contra ciclo nos dados e limita a profundidade. */
  const add = (recipe: readonly RecipeEntry[] | undefined, times: number, path: readonly string[] = []) => {
    if (!recipe || !(times > 0)) return;
    for (const line of recipe) {
      if ("componentProductId" in line) {
        if (path.includes(line.componentProductId) || path.length >= MAX_COMPONENT_DEPTH) continue;
        add(book.products.get(line.componentProductId), times * line.qty, [...path, line.componentProductId]);
      } else {
        raw.set(line.ingredientId, (raw.get(line.ingredientId) ?? 0) + line.netQty * line.wasteFactor * times);
      }
    }
  };

  for (const item of items) {
    if (!(item.quantity > 0)) continue;
    if (item.productId) add(book.products.get(item.productId), item.quantity, [item.productId]);
    for (const addon of item.addons) {
      if (addon.addonId) add(book.addons.get(addon.addonId), item.quantity * addon.quantity);
    }
  }

  const lines: ConsumptionLine[] = [];
  for (const [ingredientId, total] of raw) {
    const qty = settle(total);
    if (qty <= 0) continue;
    const unitCostMicro = avgCostMicro.get(ingredientId) ?? 0;
    lines.push({ ingredientId, qty, unitCostMicro, costCents: costCents(qty, unitCostMicro) });
  }
  return { lines, theoreticalCmvCents: lines.reduce((sum, l) => sum + l.costCents, 0) };
}

export type MovementRow = { ingredientId: string; qtyBaseUnit: number; unitCostMicro: number; totalCostCents: number };

/** Estorno do cancelamento: devolve exatamente o que saiu, ao mesmo custo (o custo médio não é recalculado). */
export function buildCancelReversal(outRows: readonly MovementRow[]): MovementRow[] {
  return outRows.map((r) => ({ ...r, qtyBaseUnit: -r.qtyBaseUnit }));
}
