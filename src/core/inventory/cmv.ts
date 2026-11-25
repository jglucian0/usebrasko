/** CMV real × teórico e alertas de estoque mínimo. Regra pura. */
import type { BaseUnit } from "./units";

export const CMV_DIVERGENCE_THRESHOLD_PCT = 3;

export type CmvDivergence = {
  status: "OK" | "ALERT" | "BELOW" | "NO_REAL" | "NO_THEORETICAL";
  /** Real - teórico (positivo = gastou mais do que as fichas previam: perda/desperdício). */
  divergenceCents: number;
  /** Sobre o teórico, 2 casas. */
  divergencePct: number;
};

/**
 * Compara o CMV real (estoque inicial + compras - estoque final) com o teórico (soma das baixas por ficha).
 * Alerta quando o real passa do teórico em mais que o limite (padrão 3%).
 */
export function calculateCmvDivergence(input: {
  theoreticalCents: number;
  realCents: number | null;
  thresholdPct?: number;
}): CmvDivergence {
  const threshold = input.thresholdPct ?? CMV_DIVERGENCE_THRESHOLD_PCT;
  if (input.realCents === null) return { status: "NO_REAL", divergenceCents: 0, divergencePct: 0 };
  if (input.theoreticalCents <= 0) return { status: "NO_THEORETICAL", divergenceCents: 0, divergencePct: 0 };

  const divergenceCents = input.realCents - input.theoreticalCents;
  const divergencePct = Math.round((divergenceCents / input.theoreticalCents) * 10_000) / 100;
  // Comparação em inteiros: 3% exato não alerta.
  if (divergenceCents * 100 > input.theoreticalCents * threshold) return { status: "ALERT", divergenceCents, divergencePct };
  if (divergenceCents * 100 < -input.theoreticalCents * threshold) return { status: "BELOW", divergenceCents, divergencePct };
  return { status: "OK", divergenceCents, divergencePct };
}

export type StockLevel = {
  id: string;
  name: string;
  baseUnit: BaseUnit;
  currentStockBaseQty: number;
  minStockBaseQty: number;
  active: boolean;
};

/** Insumos ativos com mínimo definido e estoque no mínimo ou abaixo; esgotados primeiro, depois o mais crítico. */
export function findLowStock<T extends StockLevel>(list: readonly T[]): (T & { depleted: boolean })[] {
  return list
    .filter((i) => i.active && i.minStockBaseQty > 0 && i.currentStockBaseQty <= i.minStockBaseQty)
    .map((i) => ({ ...i, depleted: i.currentStockBaseQty <= 0 }))
    .sort((a, b) => {
      if (a.depleted !== b.depleted) return a.depleted ? -1 : 1;
      return a.currentStockBaseQty / a.minStockBaseQty - b.currentStockBaseQty / b.minStockBaseQty;
    });
}
