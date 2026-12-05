import { describe, expect, it } from "vitest";

import { PLANS, SIMULATOR } from "@/data/marketing-content";

import { calculateCmv, cmvLevel, planPrice, recommendPlan, simulateProfit, simulateRecoveredProfit, type SitePlan } from "./marketing-calculators";

const plans: SitePlan[] = [
  { id: "a", name: "A", summary: "", maxRevenueCents: 800_000, monthlyPriceCents: 10_000 },
  { id: "b", name: "B", summary: "", maxRevenueCents: null, monthlyPriceCents: null },
];
const profit = (revenueCents: number, ratePercent = 23, ticketCents = 5_500) => simulateProfit({ revenueCents, ratePercent, ticketCents }, plans);

describe("simulador de lucro recuperado", () => {
  it("recomenda o plano pelo faturamento, com o teto incluso", () => {
    expect(recommendPlan(300_000, plans).id).toBe("a");
    expect(recommendPlan(800_000, plans).id).toBe("a");
    expect(recommendPlan(800_001, plans).id).toBe("b");
    expect(() => recommendPlan(1, [])).toThrow();
  });

  it("com mensalidade: desconta o plano, anualiza e calcula os pedidos do payback", () => {
    expect(profit(500_000)).toMatchObject({ commissionCents: 115_000, monthlyGainCents: 105_000, yearlyGainCents: 1_260_000, commissionPerOrderCents: 1_265, paybackOrders: 8 });
  });

  it("sob consulta: o ganho é a própria comissão e não há payback inventado", () => {
    expect(profit(8_000_000, 27)).toMatchObject({ commissionCents: 2_160_000, planPriceCents: null, monthlyGainCents: 2_160_000, paybackOrders: null });
  });

  it("não esconde ganho negativo e ignora entradas inválidas", () => {
    expect(profit(10_000, 12).monthlyGainCents).toBe(-8_800);
    expect(profit(-10).commissionCents).toBe(0);
    expect(profit(500_000, 0).paybackOrders).toBeNull();
    expect(profit(500_000, 23, 0).paybackOrders).toBeNull();
    expect(profit(Number.NaN, Number.NaN, Number.NaN)).toMatchObject({ commissionCents: 0, commissionPerOrderCents: 0 });
    expect(profit(100_000, 500).commissionCents).toBe(100_000);
  });

  it("a configuração publicada cobre o controle deslizante e as três taxas", () => {
    expect([SIMULATOR.minCents, SIMULATOR.maxCents]).toEqual([0, 8_000_000]);
    expect([SIMULATOR.initialCents, SIMULATOR.customers.initial]).toEqual([1_500_000, 500]);
    expect((SIMULATOR.maxCents - SIMULATOR.minCents) % SIMULATOR.stepCents).toBe(0);
    expect(SIMULATOR.rates).toEqual([12, 23, 27]);
    expect(SIMULATOR.rates).toContain(SIMULATOR.initialRate);
    expect(PLANS.at(-1)?.maxRevenueCents).toBeNull();
    const ceilings = PLANS.slice(0, -1).map((p) => p.maxRevenueCents!);
    expect(ceilings).toEqual([...ceilings].sort((a, b) => a - b));
  });
});

describe("tabela publicada", () => {
  const priceFor = (revenueCents: number) => planPrice(revenueCents, recommendPlan(revenueCents, PLANS));

  it("R$ 89,90 até 3 mil, 3,5% até 8 mil e teto de R$ 280 acima", () => {
    expect([0, 300_000, 350_000, 600_000, 750_000, 800_000, 800_100, 8_000_000].map(priceFor)).toEqual([8_990, 8_990, 12_300, 21_000, 26_300, 28_000, 28_000, 28_000]);
  });

  it("a mensalidade nunca diminui quando o faturamento sobe", () => {
    const prices = Array.from({ length: 201 }, (_, i) => priceFor(i * 5_000)!);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
  });
});

describe("lucro recuperado: taxa economizada + recompra da base", () => {
  const scenario = { minPercent: 15, maxPercent: 20 };
  const gain = (activeCustomers: number, revenueCents = 2_000_000) => simulateRecoveredProfit({ revenueCents, ratePercent: 23, ticketCents: 5_500, activeCustomers }, plans, scenario);

  it("soma a comissão às vendas de 15% da base, anualiza e mostra o cenário de 20% à parte", () => {
    expect(gain(600)).toMatchObject({ commissionCents: 460_000, extraOrders: 90, repurchaseCents: 495_000, repurchaseUpperCents: 660_000, monthlyCents: 955_000, yearlyCents: 11_460_000, baseLooksLarge: false });
  });

  it("com mensalidade publicada, o total já a desconta", () => {
    expect(gain(100, 500_000)).toMatchObject({ commissionCents: 115_000, repurchaseCents: 82_500, monthlyCents: 187_500, yearlyCents: 2_250_000 });
  });

  it("não promete meio pedido e ignora base inválida", () => {
    expect(gain(105).extraOrders).toBe(15);
    expect(gain(-5)).toMatchObject({ extraOrders: 0, repurchaseUpperCents: 0 });
    expect(gain(Number.NaN).repurchaseCents).toBe(0);
  });

  it("avisa quando a base é grande demais para o faturamento", () => {
    expect(gain(2_500, 300_000).baseLooksLarge).toBe(true);
  });

  it("os controles publicados cobrem a faixa pedida", () => {
    expect([SIMULATOR.customers.min, SIMULATOR.customers.max]).toEqual([100, 2500]);
    expect((SIMULATOR.customers.max - SIMULATOR.customers.min) % SIMULATOR.customers.step).toBe(0);
    expect(SIMULATOR.repurchase).toEqual(scenario);
    for (const { value } of SIMULATOR.revenueShortcuts) expect((value - SIMULATOR.minCents) % SIMULATOR.stepCents).toBe(0);
    for (const value of SIMULATOR.customers.shortcuts) expect((value - SIMULATOR.customers.min) % SIMULATOR.customers.step).toBe(0);
  });
});

const input = (openingStockCents: number, purchasesCents: number, closingStockCents: number, revenueCents: number) => ({ openingStockCents, purchasesCents, closingStockCents, revenueCents });

describe("calculadora de CMV", () => {
  it("CMV = estoque inicial + compras - estoque final, e o percentual sobre a receita", () => {
    expect(calculateCmv(input(500_000, 1_200_000, 400_000, 5_000_000))).toEqual({ cmvCents: 1_300_000, percent: 26, level: "IDEAL", inconsistent: false, recoverableCents: 0 });
  });
  it("acima do ideal, mostra quanto a margem recupera voltando a 28%", () => {
    expect(calculateCmv(input(500_000, 1_200_000, 400_000, 4_000_000))).toMatchObject({ percent: 32.5, level: "ATTENTION", recoverableCents: 180_000 });
    expect(calculateCmv(input(0, 2_000_000, 0, 4_000_000))).toMatchObject({ level: "ALERT", recoverableCents: 880_000 });
  });
  it("receita zero não divide: sem percentual nem diagnóstico", () => {
    expect(calculateCmv(input(100, 200, 50, 0))).toEqual({ cmvCents: 250, percent: null, level: null, inconsistent: false, recoverableCents: 0 });
  });
  it("estoque final maior que o disponível é incoerente", () => {
    expect(calculateCmv(input(100, 0, 500, 1000))).toMatchObject({ cmvCents: -400, percent: null, level: null, inconsistent: true });
  });
  it("faixas: até 28 ideal, até 35 atenção, acima alerta", () => {
    expect([0, 28, 28.1, 29, 35, 35.1, 80].map(cmvLevel)).toEqual(["IDEAL", "IDEAL", "ATTENTION", "ATTENTION", "ATTENTION", "ALERT", "ALERT"]);
  });
  it("classifica o mesmo número que mostra (1 casa)", () => {
    expect(calculateCmv(input(0, 28_004, 0, 100_000))).toMatchObject({ percent: 28, level: "IDEAL", recoverableCents: 0 });
    expect(calculateCmv(input(0, 35_100, 0, 100_000))).toMatchObject({ percent: 35.1, level: "ALERT" });
  });
});
