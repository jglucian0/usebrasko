import { describe, expect, it } from "vitest";

import { calculateChange, calculateSettlement, type SettlementOrder } from "./settlement";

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
