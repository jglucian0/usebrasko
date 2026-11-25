/**
 * Taxa real do meio de pagamento (conta 4.01) a partir do que o Asaas informa no webhook.
 * Regra pura: a infra grava o resultado; aqui só se decide o valor e o que fazer com o lançamento estimado.
 */
import type { EntryStatus } from "./chart-of-accounts";

/** `value − netValue` em centavos (cada lado arredondado ANTES da subtração, sem erro de float). Nulo se não confiável. */
export function realPaymentFeeCents(value: number, netValue: number | null | undefined): number | null {
  if (netValue === null || netValue === undefined) return null;
  if (!Number.isFinite(value) || !Number.isFinite(netValue)) return null;
  const gross = Math.round(value * 100);
  const net = Math.round(netValue * 100);
  if (gross < 0 || net < 0 || net > gross) return null;
  return gross - net;
}

export type FeeAdjustment = { action: "NONE" } | { action: "CANCEL" } | { action: "UPDATE"; amountCents: number };

/**
 * Compara o lançamento 4.01 existente (estimado) com a taxa real. O razão não aceita valor zero, então taxa
 * real zero cancela o lançamento. Sem lançamento ainda: nada a fazer (ele já nasce com a taxa real gravada).
 */
export function planFeeAdjustment(existing: { amountCents: number; status: EntryStatus } | null, realCents: number): FeeAdjustment {
  if (!existing) return { action: "NONE" };
  if (realCents === 0) return existing.status === "CANCELLED" ? { action: "NONE" } : { action: "CANCEL" };
  if (existing.status !== "CANCELLED" && existing.amountCents === realCents) return { action: "NONE" };
  return { action: "UPDATE", amountCents: realCents };
}
