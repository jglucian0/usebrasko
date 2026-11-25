import { describe, expect, it } from "vitest";

import { allocateInvoiceTotal, planNfeImport, type ImportLine } from "./nfe-import";
import type { ParsedNfe } from "./nfe-xml-parser";

const nfe = (over: Partial<ParsedNfe> = {}): ParsedNfe => ({
  accessKey: "35260512345678000195550010000012341000012345",
  number: "1234",
  series: "1",
  issuedOn: "2026-05-10",
  supplier: { cnpj: "12345678000195", name: "DISTRIBUIDORA BOM SABOR" },
  totalCents: 65_423,
  items: [
    { lineNumber: 1, code: "CARNE01", name: "Hambúrguer 120g", unit: "CX", qty: 2, unitPrice: 180, totalCents: 36_000 },
    { lineNumber: 2, code: "QJ-FAT", name: "Queijo fatiado", unit: "KG", qty: 5.25, unitPrice: 38.9, totalCents: 20_423 },
    { lineNumber: 3, code: "COCA2L", name: "Refrigerante 2L", unit: "UN", qty: 12, unitPrice: 7.5, totalCents: 9_000 },
  ],
  ...over,
});

const ING = new Map([
  ["i-carne", { baseUnit: "G" as const }],
  ["i-queijo", { baseUnit: "G" as const }],
  ["i-refri", { baseUnit: "UN" as const }],
]);

const lines = (over: Partial<Record<number, Partial<ImportLine>>> = {}): ImportLine[] => [
  { lineNumber: 1, ingredientId: "i-carne", factor: 12_000, ignore: false, ...over[1] },
  { lineNumber: 2, ingredientId: "i-queijo", factor: null, ignore: false, ...over[2] },
  { lineNumber: 3, ingredientId: "i-refri", factor: null, ignore: false, ...over[3] },
];

describe("allocateInvoiceTotal", () => {
  it("sem diferença: devolve os próprios valores", () => {
    expect(allocateInvoiceTotal([100, 200, 300], 600)).toEqual([100, 200, 300]);
  });
  it("rateia frete/impostos proporcionalmente e fecha no total exato", () => {
    const r = allocateInvoiceTotal([100, 200, 300], 700);
    expect(r.reduce((s, v) => s + v, 0)).toBe(700);
    expect(r[2]).toBeGreaterThan(r[1]);
  });
  it("rateia desconto (total menor)", () => {
    const r = allocateInvoiceTotal([5_000, 5_000], 9_000);
    expect(r).toEqual([4_500, 4_500]);
  });
  it("resto de centavos é distribuído sem perder nem criar dinheiro", () => {
    const r = allocateInvoiceTotal([1, 1, 1], 4);
    expect(r.reduce((s, v) => s + v, 0)).toBe(4);
  });
  it("itens zerados dividem por igual", () => {
    expect(allocateInvoiceTotal([0, 0], 100)).toEqual([50, 50]);
  });
  it("lista vazia", () => {
    expect(allocateInvoiceTotal([], 100)).toEqual([]);
  });
});

describe("planNfeImport", () => {
  it("converte unidades, soma custo e monta a entrada de estoque por insumo", () => {
    const plan = planNfeImport({ nfe: nfe(), lines: lines(), ingredients: ING });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const by = Object.fromEntries(plan.purchases.map((p) => [p.ingredientId, p]));
    expect(by["i-carne"]).toMatchObject({ qty: 24_000, totalCostCents: 36_000 }); // 2 CX × 12000 g
    expect(by["i-queijo"]).toMatchObject({ qty: 5_250, totalCostCents: 20_423 }); // 5,25 kg
    expect(by["i-refri"]).toMatchObject({ qty: 12, totalCostCents: 9_000 });
    expect(by["i-carne"].unitCostMicro).toBe(1_500_000); // 36000 c / 24000 g = 1,5 c/g
  });

  it("lança a compra inteira (vNF) em 3.01 com competência na emissão e chave como sourceId", () => {
    const plan = planNfeImport({ nfe: nfe(), lines: lines(), ingredients: ING });
    if (!plan.ok) throw new Error("esperava ok");
    expect(plan.entry).toMatchObject({
      accountCode: "3.01",
      amountCents: 65_423,
      competenceDate: "2026-05-10",
      sourceType: "NFE_XML",
      sourceId: "35260512345678000195550010000012341000012345",
    });
    expect(plan.entry.description).toContain("1234");
    expect(plan.entry.description).toContain("DISTRIBUIDORA BOM SABOR");
  });

  it("frete e impostos da nota entram no custo dos insumos (soma do estoque = vNF)", () => {
    const plan = planNfeImport({ nfe: nfe({ totalCents: 70_000 }), lines: lines(), ingredients: ING });
    if (!plan.ok) throw new Error("esperava ok");
    expect(plan.purchases.reduce((s, p) => s + p.totalCostCents, 0)).toBe(70_000);
    expect(plan.entry.amountCents).toBe(70_000);
  });

  it("itens ignorados ficam fora do estoque mas dentro da compra", () => {
    const plan = planNfeImport({ nfe: nfe(), lines: lines({ 3: { ignore: true, ingredientId: null } }), ingredients: ING });
    if (!plan.ok) throw new Error("esperava ok");
    expect(plan.purchases.map((p) => p.ingredientId).sort()).toEqual(["i-carne", "i-queijo"]);
    expect(plan.purchases.reduce((s, p) => s + p.totalCostCents, 0)).toBe(56_423);
    expect(plan.entry.amountCents).toBe(65_423);
  });

  it("dois itens da nota no mesmo insumo viram uma entrada só (constraint única)", () => {
    const n = nfe({
      items: [
        { lineNumber: 1, code: "A", name: "Carne A", unit: "KG", qty: 1, unitPrice: 30, totalCents: 3_000 },
        { lineNumber: 2, code: "B", name: "Carne B", unit: "KG", qty: 2, unitPrice: 40, totalCents: 8_000 },
      ],
      totalCents: 11_000,
    });
    const plan = planNfeImport({
      nfe: n,
      lines: [
        { lineNumber: 1, ingredientId: "i-carne", factor: null, ignore: false },
        { lineNumber: 2, ingredientId: "i-carne", factor: null, ignore: false },
      ],
      ingredients: ING,
    });
    if (!plan.ok) throw new Error("esperava ok");
    expect(plan.purchases).toHaveLength(1);
    expect(plan.purchases[0]).toMatchObject({ qty: 3_000, totalCostCents: 11_000 });
  });

  it("item sem mapeamento bloqueia a importação", () => {
    const plan = planNfeImport({ nfe: nfe(), lines: lines({ 2: { ingredientId: null } }), ingredients: ING });
    expect(plan.ok).toBe(false);
    if (plan.ok) return;
    expect(plan.errors).toContainEqual({ lineNumber: 2, reason: "UNMAPPED" });
  });

  it("embalagem sem fator bloqueia (CX sem '1 CX = N g')", () => {
    const plan = planNfeImport({ nfe: nfe(), lines: lines({ 1: { factor: null } }), ingredients: ING });
    expect(plan.ok).toBe(false);
    if (plan.ok) return;
    expect(plan.errors).toContainEqual({ lineNumber: 1, reason: "NEEDS_FACTOR" });
  });

  it("insumo inexistente ou unidade incompatível bloqueia", () => {
    const a = planNfeImport({ nfe: nfe(), lines: lines({ 3: { ingredientId: "fantasma" } }), ingredients: ING });
    expect(a.ok).toBe(false);
    const b = planNfeImport({ nfe: nfe(), lines: lines({ 2: { ingredientId: "i-refri" } }), ingredients: ING });
    expect(b.ok).toBe(false);
    if (!b.ok) expect(b.errors).toContainEqual({ lineNumber: 2, reason: "INCOMPATIBLE" });
  });

  it("nota toda ignorada não tem o que importar", () => {
    const plan = planNfeImport({
      nfe: nfe(),
      lines: [1, 2, 3].map((n) => ({ lineNumber: n, ingredientId: null, factor: null, ignore: true })),
      ingredients: ING,
    });
    expect(plan.ok).toBe(false);
    if (!plan.ok) expect(plan.errors).toContainEqual({ lineNumber: 0, reason: "NOTHING_TO_IMPORT" });
  });

  it("mesma nota processada duas vezes gera as mesmas chaves (idempotência)", () => {
    const a = planNfeImport({ nfe: nfe(), lines: lines(), ingredients: ING });
    const b = planNfeImport({ nfe: nfe(), lines: lines(), ingredients: ING });
    expect(a).toEqual(b);
    if (a.ok) expect(a.entry.sourceId).toBe(nfe().accessKey);
  });
});
