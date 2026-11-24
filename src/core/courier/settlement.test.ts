import { describe, expect, it } from "vitest";

import { calculateChange, calculateSettlement, describeBalance, formatSettlementLine, paymentShortLabel, periodFooter, summarizeLines, type SettlementEntry, type SettlementOrder } from "./settlement";

const order = (o: Partial<SettlementOrder>): SettlementOrder => ({
  totalCents: 5000,
  deliveryFeeCents: 700,
  paymentMethod: "PIX",
  ...o,
});

describe("calculateChange", () => {
  it("devolve a diferença quando há troco", () => {
    expect(calculateChange(5000, 10000)).toBe(5000);
  });
  it("sem troco quando paga o valor exato, menor ou não informou", () => {
    expect(calculateChange(5000, 5000)).toBeNull();
    expect(calculateChange(5000, 3000)).toBeNull();
    expect(calculateChange(5000, null)).toBeNull();
  });
});

describe("calculateSettlement", () => {
  it("separa online, dinheiro e maquininha e soma as taxas", () => {
    const r = calculateSettlement([
      order({ paymentMethod: "PIX" }),
      order({ paymentMethod: "CASH", totalCents: 4000, deliveryFeeCents: 800 }),
      order({ paymentMethod: "CASH", totalCents: 2500, deliveryFeeCents: 700 }),
      order({ paymentMethod: "CARD_ON_DELIVERY", totalCents: 3000, deliveryFeeCents: 900 }),
    ]);
    expect(r.deliveries).toBe(4);
    expect(r.feesCents).toBe(700 + 800 + 700 + 900);
    expect(r.cashCents).toBe(6500);
    expect(r.cardMachineCents).toBe(3000);
    expect(r.paidOnlineCents).toBe(5000);
    expect(r.cashToReturnCents).toBe(6500);
    // quanto a loja deve ao motoboy (taxas) menos o dinheiro que ele está segurando
    expect(r.netToCourierCents).toBe(3100 - 6500);
  });

  it("lista vazia zera tudo", () => {
    expect(calculateSettlement([])).toEqual({
      deliveries: 0,
      feesCents: 0,
      cashCents: 0,
      cardMachineCents: 0,
      paidOnlineCents: 0,
      cashToReturnCents: 0,
      netToCourierCents: 0,
    });
  });
});

describe("describeBalance", () => {
  it("dinheiro maior que as taxas: devolver ao caixa", () => {
    expect(describeBalance(3100 - 6500)).toEqual({ kind: "RETURN", cents: 3400 });
  });
  it("taxas maiores que o dinheiro: receber da loja", () => {
    expect(describeBalance(2100)).toEqual({ kind: "RECEIVE", cents: 2100 });
  });
  it("zerado: quites", () => {
    expect(describeBalance(0)).toEqual({ kind: "EVEN", cents: 0 });
  });
});

describe("formatSettlementLine", () => {
  const base = { orderNumber: 131, feeCents: 700, totalCents: 5898 };
  it("maquininha, dinheiro e online", () => {
    expect(formatSettlementLine({ ...base, paymentMethod: "CARD_ON_DELIVERY" })).toBe("#131 • R$ 7,00 taxa • R$ 58,98 maquininha");
    expect(formatSettlementLine({ ...base, paymentMethod: "CASH" })).toBe("#131 • R$ 7,00 taxa • R$ 58,98 dinheiro");
    expect(formatSettlementLine({ ...base, paymentMethod: "PIX" })).toBe("#131 • R$ 7,00 taxa • pago online");
  });
});

describe("periodFooter e summarizeLines", () => {
  const e = (o: Partial<SettlementEntry>): SettlementEntry => ({ orderNumber: 1, feeCents: 700, totalCents: 5000, paymentMethod: "CASH", at: "2026-11-24T20:00:00Z", settled: false, ...o });
  it("só o não acertado entra no saldo", () => {
    expect(periodFooter([e({ totalCents: 6500 }), e({ orderNumber: 2, settled: true, totalCents: 9000 })])).toEqual({ kind: "RETURN", cents: 5800 });
  });
  it("taxas maiores que o dinheiro: receber", () => {
    expect(periodFooter([e({ paymentMethod: "PIX" })])).toEqual({ kind: "RECEIVE", cents: 700 });
  });
  it("tudo acertado ou lista vazia", () => {
    expect(periodFooter([e({ settled: true })])).toEqual({ kind: "SETTLED", cents: 0 });
    expect(periodFooter([])).toEqual({ kind: "SETTLED", cents: 0 });
  });
  it("totais da lista e rótulo de pagamento", () => {
    const t = summarizeLines([e({ totalCents: 4000 }), e({ paymentMethod: "CARD_ON_DELIVERY", totalCents: 3000 })]);
    expect(t).toMatchObject({ deliveries: 2, feesCents: 1400, cashCents: 4000, cardMachineCents: 3000 });
    expect(paymentShortLabel("PIX")).toBe("Online");
    expect(paymentShortLabel("CASH")).toBe("Dinheiro");
  });
});
