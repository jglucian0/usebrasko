import { describe, expect, it } from "vitest";

import {
  RTC_CBS_BPS,
  RTC_IBS_BPS,
  computeOrderTax,
  effectiveRateFromRbt12,
  isValidCsosn,
  resolveTaxSettings,
  splitOrderRevenue,
  type TaxSettings,
} from "./das";

const simples = (over: Partial<TaxSettings> = {}): TaxSettings => ({
  taxRegime: "SIMPLES_NACIONAL",
  cnaePrincipal: "5611-2/01",
  rbt12Cents: 0,
  effectiveDasRateBps: 450,
  enableRtcTransition: false,
  csosnDefault: "102",
  ncmDefault: "",
  monophasicProductIds: [],
  ...over,
});

describe("splitOrderRevenue", () => {
  it("sem monofásico: tudo é tributado integralmente", () => {
    expect(splitOrderRevenue({ subtotalCents: 5000, deliveryFeeCents: 500, discountCents: 0, monophasicSubtotalCents: 0 })).toEqual({
      normalCents: 5500,
      monophasicCents: 0,
    });
  });

  it("o desconto é rateado proporcionalmente ao subtotal e o frete é tributado normal", () => {
    // subtotal 10000 (3000 monofásico), desconto 1000 -> monofásico líquido 2700
    expect(splitOrderRevenue({ subtotalCents: 10000, deliveryFeeCents: 500, discountCents: 1000, monophasicSubtotalCents: 3000 })).toEqual({
      normalCents: 6300 + 500,
      monophasicCents: 2700,
    });
  });

  it("a soma sempre fecha com o total do pedido (sem perder centavo)", () => {
    const r = splitOrderRevenue({ subtotalCents: 3333, deliveryFeeCents: 777, discountCents: 111, monophasicSubtotalCents: 1111 });
    expect(r.normalCents + r.monophasicCents).toBe(3333 + 777 - 111);
  });

  it("monofásico maior que o subtotal é limitado ao subtotal", () => {
    const r = splitOrderRevenue({ subtotalCents: 1000, deliveryFeeCents: 0, discountCents: 0, monophasicSubtotalCents: 5000 });
    expect(r).toEqual({ normalCents: 0, monophasicCents: 1000 });
  });

  it("subtotal zero não divide por zero", () => {
    expect(splitOrderRevenue({ subtotalCents: 0, deliveryFeeCents: 500, discountCents: 0, monophasicSubtotalCents: 0 })).toEqual({
      normalCents: 500,
      monophasicCents: 0,
    });
  });
});

describe("computeOrderTax — Simples Nacional", () => {
  it("DAS incide só sobre a parte tributada integralmente", () => {
    const r = computeOrderTax(simples(), { normalCents: 8000, monophasicCents: 2000 });
    expect(r.taxableBaseCents).toBe(8000);
    expect(r.provisionCents).toBe(360); // 8000 * 4,50%
  });

  it("sem monofásico equivale à alíquota sobre o total", () => {
    expect(computeOrderTax(simples(), { normalCents: 10000, monophasicCents: 0 }).provisionCents).toBe(450);
  });

  it("pedido só de monofásico não gera DAS", () => {
    expect(computeOrderTax(simples(), { normalCents: 0, monophasicCents: 4000 }).provisionCents).toBe(0);
  });

  it("alíquota zero não provisiona", () => {
    expect(computeOrderTax(simples({ effectiveDasRateBps: 0 }), { normalCents: 10000, monophasicCents: 0 }).provisionCents).toBe(0);
  });

  it("arredonda ao centavo mais próximo", () => {
    expect(computeOrderTax(simples({ effectiveDasRateBps: 450 }), { normalCents: 1111, monophasicCents: 0 }).provisionCents).toBe(50);
  });
});

describe("computeOrderTax — MEI e Lucro Presumido", () => {
  it("MEI paga DAS fixo mensal: não há provisão por pedido", () => {
    const r = computeOrderTax(simples({ taxRegime: "MEI", effectiveDasRateBps: 450 }), { normalCents: 10000, monophasicCents: 0 });
    expect(r.provisionCents).toBe(0);
  });

  it("Lucro Presumido usa a alíquota efetiva informada sobre a base tributada", () => {
    const r = computeOrderTax(simples({ taxRegime: "LUCRO_PRESUMIDO", effectiveDasRateBps: 1133 }), { normalCents: 10000, monophasicCents: 0 });
    expect(r.provisionCents).toBe(1133);
  });
});

describe("computeOrderTax — transição IBS/CBS (RTC)", () => {
  it("destaca CBS 0,9% e IBS 0,1% sobre a receita total quando ligado, sem somar à provisão", () => {
    const r = computeOrderTax(simples({ enableRtcTransition: true }), { normalCents: 8000, monophasicCents: 2000 });
    expect(RTC_CBS_BPS).toBe(90);
    expect(RTC_IBS_BPS).toBe(10);
    expect(r.rtc).toEqual({ cbsCents: 90, ibsCents: 10 });
    expect(r.provisionCents).toBe(360);
  });

  it("desligado: sem destaque", () => {
    expect(computeOrderTax(simples(), { normalCents: 10000, monophasicCents: 0 }).rtc).toBeNull();
  });
});

describe("effectiveRateFromRbt12 (Simples, Anexo I)", () => {
  it("1ª faixa: alíquota nominal de 4%", () => {
    expect(effectiveRateFromRbt12(15_000_000)).toBe(400);
  });
  it("2ª faixa: (RBT12 × 7,3% − 5.940) / RBT12", () => {
    // RBT12 = R$ 300.000 -> (300000*0.073 - 5940)/300000 = 5,32%
    expect(effectiveRateFromRbt12(30_000_000)).toBe(532);
  });
  it("faixa do teto (R$ 4,8 mi): 19% menos parcela", () => {
    expect(effectiveRateFromRbt12(480_000_000)).toBe(1113); // (4.800.000*0,19 - 378.000)/4.800.000 = 11,125% -> 1113
  });
  it("acima do teto do Simples devolve nulo", () => {
    expect(effectiveRateFromRbt12(480_000_001)).toBeNull();
  });
  it("RBT12 zero ou negativo devolve nulo (usa a primeira faixa só com receita informada)", () => {
    expect(effectiveRateFromRbt12(0)).toBeNull();
    expect(effectiveRateFromRbt12(-1)).toBeNull();
  });
});

describe("isValidCsosn", () => {
  it("aceita os códigos do Simples e rejeita o resto", () => {
    for (const c of ["101", "102", "103", "201", "202", "203", "300", "400", "500", "900"]) expect(isValidCsosn(c)).toBe(true);
    for (const c of ["000", "10", "1020", "abc", ""]) expect(isValidCsosn(c)).toBe(false);
  });
});

describe("resolveTaxSettings", () => {
  it("padrões seguros quando não há configuração", () => {
    const s = resolveTaxSettings(null);
    expect(s.taxRegime).toBe("SIMPLES_NACIONAL");
    expect(s.effectiveDasRateBps).toBe(0);
    expect(s.csosnDefault).toBe("102");
    expect(s.enableRtcTransition).toBe(false);
    expect(s.monophasicProductIds).toEqual([]);
  });

  it("valores inválidos voltam ao padrão", () => {
    const s = resolveTaxSettings({ taxRegime: "XPTO", effectiveDasRateBps: -5, csosnDefault: "7", rbt12Cents: 1.5, monophasicProductIds: "x" });
    expect(s.taxRegime).toBe("SIMPLES_NACIONAL");
    expect(s.effectiveDasRateBps).toBe(0);
    expect(s.csosnDefault).toBe("102");
    expect(s.rbt12Cents).toBe(0);
    expect(s.monophasicProductIds).toEqual([]);
  });

  it("mantém valores válidos", () => {
    const s = resolveTaxSettings({ taxRegime: "MEI", effectiveDasRateBps: 450, csosnDefault: "500", enableRtcTransition: true, monophasicProductIds: ["a", "a", "b"] });
    expect(s).toMatchObject({ taxRegime: "MEI", effectiveDasRateBps: 450, csosnDefault: "500", enableRtcTransition: true });
    expect(s.monophasicProductIds).toEqual(["a", "b"]);
  });
});
