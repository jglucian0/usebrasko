import { describe, expect, it } from "vitest";

import { PLANS, SIMULATOR } from "@/data/marketing-content";

import { calculateCmv, cmvLevel, recommendPlan, simulateLostProfit, simulateProfit, type SitePlan } from "./marketing-calculators";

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
    expect([SIMULATOR.minCents, SIMULATOR.maxCents]).toEqual([300_000, 8_000_000]);
    expect((SIMULATOR.maxCents - SIMULATOR.minCents) % SIMULATOR.stepCents).toBe(0);
    expect(SIMULATOR.rates).toEqual([12, 23, 27]);
    expect(SIMULATOR.rates).toContain(SIMULATOR.initialRate);
    expect(PLANS.at(-1)?.maxRevenueCents).toBeNull();
    const ceilings = PLANS.slice(0, -1).map((p) => p.maxRevenueCents!);
    expect(ceilings).toEqual([...ceilings].sort((a, b) => a - b));
  });
});

describe("lucro perdido: comissão e recompra", () => {
  const scenario = { minPercent: 15, maxPercent: 20 };
  const lost = (activeCustomers: number, revenueCents = 2_000_000) => simulateLostProfit({ revenueCents, ratePercent: 23, ticketCents: 5_500, activeCustomers }, plans, scenario);

  it("soma a comissão às vendas de 15% a 20% da base pedindo uma vez a mais", () => {
    expect(lost(600)).toMatchObject({ commissionCents: 460_000, extraOrdersMin: 90, extraOrdersMax: 120, recoveredMinCents: 495_000, recoveredMaxCents: 660_000, totalMinCents: 955_000, totalMaxCents: 1_120_000, baseLooksLarge: false });
  });

  it("com mensalidade publicada, o total já a desconta", () => {
    expect(lost(100, 500_000)).toMatchObject({ commissionCents: 115_000, recoveredMinCents: 82_500, totalMinCents: 187_500 });
  });

  it("não promete meio pedido e ignora base inválida", () => {
    expect(lost(105)).toMatchObject({ extraOrdersMin: 15, extraOrdersMax: 21 });
    expect(lost(-5)).toMatchObject({ extraOrdersMax: 0, recoveredMaxCents: 0 });
    expect(lost(Number.NaN).recoveredMaxCents).toBe(0);
  });

  it("avisa quando a base é grande demais para o faturamento", () => {
    expect(lost(2_000, 300_000).baseLooksLarge).toBe(true);
  });

  it("os controles publicados cobrem a faixa pedida", () => {
    expect([SIMULATOR.customers.min, SIMULATOR.customers.max]).toEqual([100, 2000]);
    expect((SIMULATOR.customers.max - SIMULATOR.customers.min) % SIMULATOR.customers.step).toBe(0);
    expect(SIMULATOR.repurchase).toEqual(scenario);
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
