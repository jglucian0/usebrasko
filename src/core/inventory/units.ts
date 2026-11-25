/**
 * Unidades de estoque. Tudo é guardado na menor unidade base (G, ML, UN) como inteiro: sem ponto flutuante
 * no saldo. Regra pura.
 */

export const BASE_UNITS = ["G", "ML", "UN"] as const;
export type BaseUnit = (typeof BASE_UNITS)[number];

export const BASE_UNIT_LABELS: Record<BaseUnit, string> = { G: "g", ML: "ml", UN: "un" };

/** Maiúsculas, sem acento, ponto nem espaço ("Un." -> "UN", "PÇ" -> "PC"). */
export function normalizeUnit(unit: string): string {
  return unit
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[.\s]/g, "")
    .toUpperCase();
}

/** Unidades de compra que o sistema converte sozinho (embalagens como CX/PCT/FD pedem fator). */
const AUTO: Record<string, { base: BaseUnit; factor: number }> = {
  KG: { base: "G", factor: 1000 },
  G: { base: "G", factor: 1 },
  GR: { base: "G", factor: 1 },
  GRS: { base: "G", factor: 1 },
  L: { base: "ML", factor: 1000 },
  LT: { base: "ML", factor: 1000 },
  LTS: { base: "ML", factor: 1000 },
  ML: { base: "ML", factor: 1 },
  UN: { base: "UN", factor: 1 },
  UND: { base: "UN", factor: 1 },
  UNID: { base: "UN", factor: 1 },
  UNI: { base: "UN", factor: 1 },
  PC: { base: "UN", factor: 1 },
  PCA: { base: "UN", factor: 1 },
  PECA: { base: "UN", factor: 1 },
};

export type ConvertResult = { ok: true; baseQty: number } | { ok: false; reason: "NEEDS_FACTOR" | "INCOMPATIBLE" | "INVALID" };

/** Fator automático (unidades base por 1 unidade de compra) ou null quando precisa ser informado/é incompatível. */
export function suggestFactor(unit: string, target: BaseUnit): number | null {
  const auto = AUTO[normalizeUnit(unit)];
  return auto && auto.base === target ? auto.factor : null;
}

/**
 * Quantidade comprada -> inteiro na unidade base do insumo. `factor` = unidades base por 1 unidade de
 * compra (ex.: 1 CX = 12000 G); quando informado, vale sempre.
 */
export function convertPurchaseQty(input: { qty: number; unit: string; target: BaseUnit; factor?: number | null }): ConvertResult {
  if (!Number.isFinite(input.qty) || input.qty <= 0) return { ok: false, reason: "INVALID" };

  let factor: number;
  if (input.factor !== undefined && input.factor !== null) {
    if (!Number.isFinite(input.factor) || input.factor <= 0) return { ok: false, reason: "INVALID" };
    factor = input.factor;
  } else {
    const auto = AUTO[normalizeUnit(input.unit)];
    if (!auto) return { ok: false, reason: "NEEDS_FACTOR" };
    if (auto.base !== input.target) return { ok: false, reason: "INCOMPATIBLE" };
    factor = auto.factor;
  }

  const baseQty = Math.round(input.qty * factor);
  return baseQty >= 1 ? { ok: true, baseQty } : { ok: false, reason: "INVALID" };
}

/** Preço por unidade de compra conhecida (ex.: R$ 40,00 / KG) -> micro-centavos por unidade base. */
export function priceToMicroPerBase(priceCents: number, unit: string): number {
  const auto = AUTO[normalizeUnit(unit)];
  if (!auto) throw new Error(`Unidade desconhecida: ${unit}`);
  return Math.round((priceCents * 1_000_000) / auto.factor);
}

const nf = (n: number, digits = 3) => n.toLocaleString("pt-BR", { maximumFractionDigits: digits });

/** 12500 G -> "12,5 kg"; 800 G -> "800 g"; 2000 ML -> "2 L"; 40 UN -> "40 un". */
export function formatBaseQty(qty: number, unit: BaseUnit): string {
  if (unit === "G" && Math.abs(qty) >= 1000) return `${nf(qty / 1000)} kg`;
  if (unit === "ML" && Math.abs(qty) >= 1000) return `${nf(qty / 1000)} L`;
  return `${nf(qty, 0)} ${BASE_UNIT_LABELS[unit]}`;
}

/** Custo médio legível: 4.000.000 micro por G -> "R$ 40,00 / kg". */
export function formatCostPerUnit(avgCostMicro: number, unit: BaseUnit): string {
  const perPurchaseUnit = unit === "UN" ? avgCostMicro / 1_000_000 : avgCostMicro / 1000; // centavos por un / kg / L
  const label = unit === "G" ? "kg" : unit === "ML" ? "L" : "un";
  return `R$ ${(perPurchaseUnit / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} / ${label}`;
}
