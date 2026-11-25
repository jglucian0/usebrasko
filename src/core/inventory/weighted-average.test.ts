import { describe, expect, it } from "vitest";

import { applyConsumption, applyPurchase, costCents, unitCostMicro } from "./weighted-average";

describe("unitCostMicro / costCents", () => {
  it("R$ 400,00 por 10 kg = 4 centavos por grama", () => {
    expect(unitCostMicro(40_000, 10_000)).toBe(4_000_000);
  });
  it("custo de uma quantidade = qty × custo médio, arredondado em centavos", () => {
    expect(costCents(150, 4_000_000)).toBe(600); // 150 g × 4 c = 600 c
    expect(costCents(1, 4_333_333)).toBe(4); // 4,33 c
    expect(costCents(250, 4_333_333)).toBe(1083); // 1083,33 c
  });
});

describe("applyPurchase — custo médio ponderado", () => {
  it("primeira entrada define o custo", () => {
    expect(applyPurchase({ qty: 0, avgCostMicro: 0 }, { qty: 10_000, totalCostCents: 40_000 })).toEqual({ qty: 10_000, avgCostMicro: 4_000_000 });
  });

  it("várias entradas com preços diferentes, com saída no meio", () => {
    // 10 kg a R$ 40/kg
    let s = applyPurchase({ qty: 0, avgCostMicro: 0 }, { qty: 10_000, totalCostCents: 40_000 });
    // + 5 kg a R$ 50/kg -> (10000×4e6 + 25000e6) / 15000 = 4.333.333
    s = applyPurchase(s, { qty: 5_000, totalCostCents: 25_000 });
    expect(s).toEqual({ qty: 15_000, avgCostMicro: 4_333_333 });
    // consumo não muda o custo médio
    s = applyConsumption(s, 3_000);
    expect(s).toEqual({ qty: 12_000, avgCostMicro: 4_333_333 });
    // + 3 kg a R$ 36/kg -> (12000×4333333 + 10800e6) / 15000 = 4.186.666
    s = applyPurchase(s, { qty: 3_000, totalCostCents: 10_800 });
    expect(s).toEqual({ qty: 15_000, avgCostMicro: 4_186_666 });
  });

  it("mesmo preço mantém o custo", () => {
    const s = applyPurchase({ qty: 1_000, avgCostMicro: 5_000_000 }, { qty: 1_000, totalCostCents: 5_000 });
    expect(s.avgCostMicro).toBe(5_000_000);
  });

  it("estoque zerado ou negativo: o custo médio recomeça no da compra", () => {
    expect(applyPurchase({ qty: 0, avgCostMicro: 9_000_000 }, { qty: 1_000, totalCostCents: 2_000 })).toEqual({ qty: 1_000, avgCostMicro: 2_000_000 });
    expect(applyPurchase({ qty: -200, avgCostMicro: 9_000_000 }, { qty: 1_000, totalCostCents: 2_000 })).toEqual({ qty: 800, avgCostMicro: 2_000_000 });
  });

  it("valores grandes não estouram a precisão (BigInt)", () => {
    const s = applyPurchase({ qty: 2_000_000_000, avgCostMicro: 9_000_000_000 }, { qty: 1_000_000_000, totalCostCents: 0 });
    expect(s.qty).toBe(3_000_000_000);
    expect(s.avgCostMicro).toBe(6_000_000_000);
  });

  it("recusa quantidade inválida", () => {
    expect(() => applyPurchase({ qty: 0, avgCostMicro: 0 }, { qty: 0, totalCostCents: 100 })).toThrow();
  });
});

describe("applyConsumption", () => {
  it("pode ficar negativo (venda antes da compra ser lançada), sem mexer no custo", () => {
    expect(applyConsumption({ qty: 100, avgCostMicro: 2_000_000 }, 300)).toEqual({ qty: -200, avgCostMicro: 2_000_000 });
  });
  it("entrada negativa de consumo (estorno) repõe", () => {
    expect(applyConsumption({ qty: 100, avgCostMicro: 2 }, -50)).toEqual({ qty: 150, avgCostMicro: 2 });
  });
});
