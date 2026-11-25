/**
 * Planejamento da importação de uma NF-e de compra: converte unidades, rateia frete/impostos no custo e
 * monta a entrada de estoque por insumo + o lançamento financeiro. Regra pura: a infra só grava o plano.
 */
import { SYSTEM_CODES } from "@/core/finance/chart-of-accounts";
import type { PlannedEntry } from "@/core/finance/ledger-rules";
import { convertPurchaseQty, type BaseUnit } from "@/core/inventory/units";
import { unitCostMicro } from "@/core/inventory/weighted-average";

import type { ParsedNfe } from "./nfe-xml-parser";

export type ImportLine = {
  lineNumber: number;
  ingredientId: string | null;
  /** Unidades base por 1 unidade de compra (1 CX = 12000 G). Nulo = conversão automática. */
  factor: number | null;
  /** Item que não é estoque (frete, serviço): fica fora do estoque, mas dentro da compra. */
  ignore: boolean;
};

export type ImportError = {
  lineNumber: number;
  reason: "UNMAPPED" | "NEEDS_FACTOR" | "INCOMPATIBLE" | "INVALID" | "UNKNOWN_INGREDIENT" | "NOTHING_TO_IMPORT";
};

export type IngredientPurchase = { ingredientId: string; qty: number; totalCostCents: number; unitCostMicro: number };

export type NfeImportPlan =
  | { ok: true; purchases: IngredientPurchase[]; entry: PlannedEntry; totalCents: number }
  | { ok: false; errors: ImportError[] };

/**
 * Distribui `totalCents` proporcionalmente a `values` (maior resto), fechando exato no total.
 * Usado para levar frete, IPI e desconto da nota para o custo dos itens.
 */
export function allocateInvoiceTotal(values: readonly number[], totalCents: number): number[] {
  if (values.length === 0) return [];
  const total = Math.max(0, totalCents);
  const sum = values.reduce((s, v) => s + v, 0);
  const weights = sum === 0 ? values.map(() => 1) : [...values];
  const weightSum = sum === 0 ? values.length : sum;

  const exact = weights.map((w) => (w * total) / weightSum);
  const base = exact.map((x) => Math.floor(x));
  let remainder = total - base.reduce((s, v) => s + v, 0);
  const order = exact
    .map((x, index) => ({ index, frac: x - Math.floor(x) }))
    .sort((a, b) => b.frac - a.frac || a.index - b.index);
  for (const { index } of order) {
    if (remainder <= 0) break;
    base[index] += 1;
    remainder -= 1;
  }
  return base;
}

export function planNfeImport(input: {
  nfe: ParsedNfe;
  lines: readonly ImportLine[];
  ingredients: ReadonlyMap<string, { baseUnit: BaseUnit }>;
}): NfeImportPlan {
  const { nfe } = input;
  const byLine = new Map(input.lines.map((l) => [l.lineNumber, l]));
  const errors: ImportError[] = [];
  const mapped: { ingredientId: string; baseQty: number; itemCents: number }[] = [];

  for (const item of nfe.items) {
    const line = byLine.get(item.lineNumber);
    if (line?.ignore) continue;
    if (!line || !line.ingredientId) {
      errors.push({ lineNumber: item.lineNumber, reason: "UNMAPPED" });
      continue;
    }
    const ingredient = input.ingredients.get(line.ingredientId);
    if (!ingredient) {
      errors.push({ lineNumber: item.lineNumber, reason: "UNKNOWN_INGREDIENT" });
      continue;
    }
    const converted = convertPurchaseQty({ qty: item.qty, unit: item.unit, target: ingredient.baseUnit, factor: line.factor });
    if (!converted.ok) {
      errors.push({ lineNumber: item.lineNumber, reason: converted.reason });
      continue;
    }
    mapped.push({ ingredientId: line.ingredientId, baseQty: converted.baseQty, itemCents: item.totalCents });
  }

  if (errors.length > 0) return { ok: false, errors };
  if (mapped.length === 0) return { ok: false, errors: [{ lineNumber: 0, reason: "NOTHING_TO_IMPORT" }] };

  // Frete, IPI, seguro e descontos (vNF - soma dos itens) entram no custo dos itens que viram estoque.
  const itemsSum = nfe.items.reduce((s, i) => s + i.totalCents, 0);
  const mappedSum = mapped.reduce((s, m) => s + m.itemCents, 0);
  const allocated = allocateInvoiceTotal(
    mapped.map((m) => m.itemCents),
    mappedSum + (nfe.totalCents - itemsSum),
  );

  // Uma entrada por insumo: a chave única do Kardex é (origem, insumo).
  const merged = new Map<string, { qty: number; totalCostCents: number }>();
  mapped.forEach((m, i) => {
    const cur = merged.get(m.ingredientId) ?? { qty: 0, totalCostCents: 0 };
    merged.set(m.ingredientId, { qty: cur.qty + m.baseQty, totalCostCents: cur.totalCostCents + allocated[i] });
  });
  const purchases = [...merged].map(([ingredientId, v]) => ({
    ingredientId,
    qty: v.qty,
    totalCostCents: v.totalCostCents,
    unitCostMicro: unitCostMicro(v.totalCostCents, v.qty),
  }));

  return {
    ok: true,
    purchases,
    totalCents: nfe.totalCents,
    entry: {
      accountCode: SYSTEM_CODES.CMV_SUPPLIES,
      description: `NF-e ${nfe.number} — ${nfe.supplier.name || nfe.supplier.cnpj}`,
      amountCents: nfe.totalCents,
      competenceDate: nfe.issuedOn,
      settlementDate: null,
      status: "PENDING",
      paymentMethod: null,
      sourceType: "NFE_XML",
      sourceId: nfe.accessKey,
    },
  };
}
