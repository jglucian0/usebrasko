import { describe, expect, it } from "vitest";

import { isOwnerPhone, itemMappingKey, planReceiptApproval, suggestIngredientLink, supplierMappingKey } from "./receipt-approval";

describe("isOwnerPhone — só o telefone do dono aciona o fluxo", () => {
  it("casa com e sem DDI e com o 9º dígito opcional", () => {
    expect(isOwnerPhone("5544999112233", "(44) 99911-2233")).toBe(true);
    expect(isOwnerPhone("554499112233", "44999112233")).toBe(true); // wa_id sem o 9
    expect(isOwnerPhone("44999112233", "+55 44 99911-2233")).toBe(true);
  });
  it("recusa outro número, vazio e dono não configurado", () => {
    expect(isOwnerPhone("5544988887777", "44999112233")).toBe(false);
    expect(isOwnerPhone("5544999112233", null)).toBe(false);
    expect(isOwnerPhone("5544999112233", "")).toBe(false);
    expect(isOwnerPhone("", "44999112233")).toBe(false);
  });
});

const ING = new Map([
  ["queijo", { baseUnit: "G" as const, accountCode: "3.01" }],
  ["bag", { baseUnit: "UN" as const, accountCode: "3.02" }],
]);
const base = { draftId: "d1", merchantName: "Mercado X", receiptDate: "2026-11-20", ingredients: ING };

describe("planReceiptApproval", () => {
  it("converte kg->g, agrupa por insumo e por conta, ignora itens pessoais", () => {
    const plan = planReceiptApproval({
      ...base,
      lines: [
        { index: 0, ignore: false, ingredientId: "queijo", factor: null, accountCode: null, qty: 2.5, unit: "KG", totalCents: 10000 },
        { index: 1, ignore: false, ingredientId: "queijo", factor: null, accountCode: null, qty: 500, unit: "G", totalCents: 2000 },
        { index: 2, ignore: false, ingredientId: "bag", factor: null, accountCode: null, qty: 10, unit: "UN", totalCents: 1500 },
        { index: 3, ignore: false, ingredientId: null, factor: null, accountCode: "5.06", qty: 1, unit: "UN", totalCents: 800 },
        { index: 4, ignore: true, ingredientId: null, factor: null, accountCode: null, qty: 1, unit: "UN", totalCents: 9999 },
      ],
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.purchases).toEqual([
      { ingredientId: "queijo", qty: 3000, totalCostCents: 12000, unitCostMicro: 4_000_000 },
      { ingredientId: "bag", qty: 10, totalCostCents: 1500, unitCostMicro: 150_000_000 },
    ]);
    expect(plan.entries).toEqual([
      expect.objectContaining({ accountCode: "3.01", amountCents: 12000, sourceId: "d1:3.01" }),
      expect.objectContaining({ accountCode: "3.02", amountCents: 1500, sourceId: "d1:3.02" }),
      expect.objectContaining({ accountCode: "5.06", amountCents: 800, sourceId: "d1:5.06" }),
    ]);
    expect(plan.totalCents).toBe(14300); // o item ignorado fica fora
  });

  it("recusa item sem vínculo nem conta, conta fora da lista e conversão impossível", () => {
    const r = planReceiptApproval({
      ...base,
      lines: [
        { index: 0, ignore: false, ingredientId: null, factor: null, accountCode: null, qty: 1, unit: "UN", totalCents: 100 },
        { index: 1, ignore: false, ingredientId: null, factor: null, accountCode: "1.01", qty: 1, unit: "UN", totalCents: 100 },
        { index: 2, ignore: false, ingredientId: "queijo", factor: null, accountCode: null, qty: 1, unit: "CX", totalCents: 100 },
        { index: 3, ignore: false, ingredientId: "queijo", factor: null, accountCode: null, qty: 1, unit: "UN", totalCents: 100 },
      ],
    });
    expect(r).toEqual({
      ok: false,
      errors: [
        { index: 0, reason: "UNCLASSIFIED" },
        { index: 1, reason: "UNCLASSIFIED" },
        { index: 2, reason: "NEEDS_FACTOR" },
        { index: 3, reason: "INCOMPATIBLE" },
      ],
    });
  });

  it("fator manual vale (1 CX = 12000 g) e tudo ignorado não aprova nada", () => {
    const ok = planReceiptApproval({ ...base, lines: [{ index: 0, ignore: false, ingredientId: "queijo", factor: 12000, accountCode: null, qty: 2, unit: "CX", totalCents: 5000 }] });
    expect(ok.ok && ok.purchases[0].qty).toBe(24000);
    const none = planReceiptApproval({ ...base, lines: [{ index: 0, ignore: true, ingredientId: null, factor: null, accountCode: null, qty: 1, unit: "UN", totalCents: 100 }] });
    expect(none).toEqual({ ok: false, errors: [{ index: -1, reason: "NOTHING_TO_APPROVE" }] });
  });

  it("valor zerado ou negativo é inválido", () => {
    const r = planReceiptApproval({ ...base, lines: [{ index: 0, ignore: false, ingredientId: null, factor: null, accountCode: "3.01", qty: 1, unit: "UN", totalCents: 0 }] });
    expect(r).toEqual({ ok: false, errors: [{ index: 0, reason: "INVALID" }] });
  });
});

describe("suggestIngredientLink", () => {
  const ingredients = [
    { id: "queijo", name: "Queijo Mussarela", baseUnit: "G" as const },
    { id: "bacon", name: "Bacon", baseUnit: "G" as const },
  ];
  const item = { name: "BACON FATIADO 500G", qty: 1, unit: "UN", unitCents: 2000, totalCents: 2000 };

  it("prefere o mapeamento salvo do mesmo fornecedor", () => {
    const supplier = supplierMappingKey({ merchantCnpj: "12345678000190", merchantName: "X" });
    const mappings = new Map([[`${supplier}|${itemMappingKey(item)}`, { ingredientId: "queijo", factor: 500 }]]);
    expect(suggestIngredientLink({ item, supplierKey: supplier, mappings, ingredients })).toEqual({ ingredientId: "queijo", factor: 500, source: "MAPPING" });
  });
  it("sem mapeamento, usa o nome do insumo contido no item; senão nada", () => {
    expect(suggestIngredientLink({ item, supplierKey: "s", mappings: new Map(), ingredients })).toEqual({ ingredientId: "bacon", factor: null, source: "NAME" });
    expect(suggestIngredientLink({ item: { ...item, name: "SABONETE" }, supplierKey: "s", mappings: new Map(), ingredients })).toBeNull();
  });
  it("compara por palavras: sem gás NÃO casa com com gás; sem acento/caixa casa; unidade e medida não contam", () => {
    const mk = (name: string) => ({ name, qty: 1, unit: "UN", unitCents: 100, totalCents: 100 });
    const pick = (itemName: string, names: string[]) =>
      suggestIngredientLink({ item: mk(itemName), supplierKey: "s", mappings: new Map(), ingredients: names.map((n, i) => ({ id: "i" + i, name: n, baseUnit: "UN" as const })) })?.ingredientId ?? null;

    expect(pick("agua sem gas", ["Agua com Gás 500 ml"])).toBeNull();
    expect(pick("agua sem gas", ["Agua com Gás 500 ml", "Água sem Gás 500 ml"])).toBe("i1");
    expect(pick("ÁGUA SEM GÁS 500ML", ["Agua sem Gás 500 ml"])).toBe("i0");
    expect(pick("Queijo", ["Queijo Mussarela"])).toBe("i0");
    expect(pick("QUEIJO MUSSARELA KG", ["Queijo"])).toBe("i0");
    expect(pick("queijo prato", ["Queijo Mussarela", "Queijo Prato"])).toBe("i1");
    expect(pick("pao de hamburguer", ["Pão Hambúrguer", "Carne"])).toBe("i0"); // "de" é ignorado
    expect(pick("maionese", ["Maionese Heinz 2kg"])).toBe("i0");
    expect(pick("ketchup", ["Maionese"])).toBeNull();
    expect(pick("batata", ["Batata palito", "Batata doce"])).not.toBeNull(); // empate: escolhe um, o dono confere
  });

  it("chaves: CNPJ quando há, nome normalizado quando não", () => {
    expect(supplierMappingKey({ merchantCnpj: "12.345.678/0001-90", merchantName: "A" })).toBe("12345678000190");
    expect(supplierMappingKey({ merchantCnpj: null, merchantName: " Mercado  São João " })).toBe("NOME:MERCADO SAO JOAO");
    expect(itemMappingKey({ ...item, code: "789" })).toBe("789");
    expect(itemMappingKey(item)).toBe("NOME:BACON FATIADO 500G");
  });
});
