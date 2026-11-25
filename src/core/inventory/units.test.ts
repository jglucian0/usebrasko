import { describe, expect, it } from "vitest";

import { convertPurchaseQty, formatBaseQty, formatCostPerUnit, normalizeUnit, priceToMicroPerBase, suggestFactor } from "./units";

describe("normalizeUnit", () => {
  it("maiúsculas, sem acento nem ponto", () => {
    expect(normalizeUnit(" kg ")).toBe("KG");
    expect(normalizeUnit("Un.")).toBe("UN");
    expect(normalizeUnit("PÇ")).toBe("PC");
    expect(normalizeUnit("Lt")).toBe("LT");
  });
});

describe("convertPurchaseQty — conversões automáticas", () => {
  it("kg -> g", () => {
    expect(convertPurchaseQty({ qty: 2.5, unit: "KG", target: "G" })).toEqual({ ok: true, baseQty: 2500 });
  });
  it("g e ml ficam como estão", () => {
    expect(convertPurchaseQty({ qty: 400, unit: "G", target: "G" })).toEqual({ ok: true, baseQty: 400 });
    expect(convertPurchaseQty({ qty: 900, unit: "ML", target: "ML" })).toEqual({ ok: true, baseQty: 900 });
  });
  it("L -> ml (aceita LT)", () => {
    expect(convertPurchaseQty({ qty: 1.5, unit: "L", target: "ML" })).toEqual({ ok: true, baseQty: 1500 });
    expect(convertPurchaseQty({ qty: 2, unit: "LT", target: "ML" })).toEqual({ ok: true, baseQty: 2000 });
  });
  it("unidade -> UN", () => {
    expect(convertPurchaseQty({ qty: 24, unit: "UND", target: "UN" })).toEqual({ ok: true, baseQty: 24 });
  });
  it("arredonda para inteiro da unidade base (sem float)", () => {
    expect(convertPurchaseQty({ qty: 0.0004, unit: "KG", target: "G" })).toEqual({ ok: false, reason: "INVALID" });
    expect(convertPurchaseQty({ qty: 1.0004, unit: "KG", target: "G" })).toEqual({ ok: true, baseQty: 1000 });
  });
});

describe("convertPurchaseQty — embalagem e erros", () => {
  it("caixa exige fator de conversão", () => {
    expect(convertPurchaseQty({ qty: 2, unit: "CX", target: "G" })).toEqual({ ok: false, reason: "NEEDS_FACTOR" });
  });
  it("1 CX = 12000 G", () => {
    expect(convertPurchaseQty({ qty: 3, unit: "CX", target: "G", factor: 12_000 })).toEqual({ ok: true, baseQty: 36_000 });
  });
  it("caixa de 24 unidades", () => {
    expect(convertPurchaseQty({ qty: 5, unit: "CX", target: "UN", factor: 24 })).toEqual({ ok: true, baseQty: 120 });
  });
  it("o fator informado vale mesmo para unidade conhecida (pacote de 500 g marcado como KG)", () => {
    expect(convertPurchaseQty({ qty: 2, unit: "KG", target: "G", factor: 500 })).toEqual({ ok: true, baseQty: 1000 });
  });
  it("kg para insumo em UN é incompatível sem fator", () => {
    expect(convertPurchaseQty({ qty: 1, unit: "KG", target: "UN" })).toEqual({ ok: false, reason: "INCOMPATIBLE" });
  });
  it("quantidade ou fator inválidos", () => {
    expect(convertPurchaseQty({ qty: 0, unit: "KG", target: "G" })).toEqual({ ok: false, reason: "INVALID" });
    expect(convertPurchaseQty({ qty: -1, unit: "KG", target: "G" })).toEqual({ ok: false, reason: "INVALID" });
    expect(convertPurchaseQty({ qty: 1, unit: "CX", target: "G", factor: 0 })).toEqual({ ok: false, reason: "INVALID" });
  });
});

describe("suggestFactor", () => {
  it("devolve o fator automático ou null", () => {
    expect(suggestFactor("KG", "G")).toBe(1000);
    expect(suggestFactor("L", "ML")).toBe(1000);
    expect(suggestFactor("UN", "UN")).toBe(1);
    expect(suggestFactor("CX", "G")).toBeNull();
    expect(suggestFactor("KG", "UN")).toBeNull();
  });
});

describe("priceToMicroPerBase", () => {
  it("R$ 40,00 por kg = 4 centavos por grama = 4.000.000 micro-centavos", () => {
    expect(priceToMicroPerBase(4_000, "KG")).toBe(4_000_000);
  });
  it("R$ 8,50 por litro", () => {
    expect(priceToMicroPerBase(850, "L")).toBe(850_000);
  });
  it("R$ 1,20 por unidade", () => {
    expect(priceToMicroPerBase(120, "UN")).toBe(120_000_000);
  });
});

describe("formatBaseQty / formatCostPerUnit", () => {
  it("escolhe kg, L ou a própria unidade", () => {
    expect(formatBaseQty(12_500, "G")).toBe("12,5 kg");
    expect(formatBaseQty(800, "G")).toBe("800 g");
    expect(formatBaseQty(2_000, "ML")).toBe("2 L");
    expect(formatBaseQty(40, "UN")).toBe("40 un");
    expect(formatBaseQty(-30, "G")).toBe("-30 g");
  });
  it("mostra o custo por kg / L / un", () => {
    expect(formatCostPerUnit(4_000_000, "G")).toContain("40,00 / kg");
    expect(formatCostPerUnit(850_000, "ML")).toContain("8,50 / L");
    expect(formatCostPerUnit(120_000_000, "UN")).toContain("1,20 / un");
  });
});
