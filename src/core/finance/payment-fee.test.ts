import { describe, expect, it } from "vitest";

import { planFeeAdjustment, realPaymentFeeCents } from "./payment-fee";

describe("realPaymentFeeCents (value − netValue)", () => {
  it("diferença em centavos, sem erro de ponto flutuante", () => {
    expect(realPaymentFeeCents(35.9, 34.91)).toBe(99);
    expect(realPaymentFeeCents(0.3, 0.1)).toBe(20);
    expect(realPaymentFeeCents(100, 99.01)).toBe(99);
  });

  it("taxa zero é válida (promoção do gateway)", () => {
    expect(realPaymentFeeCents(50, 50)).toBe(0);
  });

  it("sem netValue não há taxa real", () => {
    expect(realPaymentFeeCents(50, null)).toBeNull();
    expect(realPaymentFeeCents(50, undefined)).toBeNull();
  });

  it("líquido maior que o bruto ou taxa maior que o bruto é dado inconsistente", () => {
    expect(realPaymentFeeCents(50, 50.01)).toBeNull();
    expect(realPaymentFeeCents(50, -1)).toBeNull();
    expect(realPaymentFeeCents(Number.NaN, 10)).toBeNull();
  });
});

describe("planFeeAdjustment", () => {
  it("sem lançamento ainda: nada a ajustar (o razão nasce com a taxa real)", () => {
    expect(planFeeAdjustment(null, 99)).toEqual({ action: "NONE" });
  });

  it("lançamento estimado diferente da taxa real: atualiza o valor", () => {
    expect(planFeeAdjustment({ amountCents: 199, status: "SETTLED" }, 99)).toEqual({ action: "UPDATE", amountCents: 99 });
  });

  it("já igual: idempotente", () => {
    expect(planFeeAdjustment({ amountCents: 99, status: "SETTLED" }, 99)).toEqual({ action: "NONE" });
  });

  it("taxa real zero cancela o lançamento (o razão não aceita valor zero)", () => {
    expect(planFeeAdjustment({ amountCents: 199, status: "SETTLED" }, 0)).toEqual({ action: "CANCEL" });
  });

  it("lançamento já cancelado e taxa zero: nada; taxa positiva reativa com o valor real", () => {
    expect(planFeeAdjustment({ amountCents: 199, status: "CANCELLED" }, 0)).toEqual({ action: "NONE" });
    expect(planFeeAdjustment({ amountCents: 199, status: "CANCELLED" }, 99)).toEqual({ action: "UPDATE", amountCents: 99 });
  });
});
