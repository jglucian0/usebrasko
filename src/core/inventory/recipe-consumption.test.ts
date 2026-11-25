import { describe, expect, it } from "vitest";

import {
  buildCancelReversal,
  computeOrderConsumption,
  type OrderItemInput,
  type RecipeBook,
} from "./recipe-consumption";

/** Cardápio de teste: pão (UN), carne (G), queijo (G), bacon (G), cheddar (G), refri (UN). */
const COST = new Map([
  ["pao", 50_000_000], // R$ 0,50 por unidade = 50 c = 50.000.000 micro
  ["carne", 8_000_000], // 8 c por g (R$ 80/kg)
  ["queijo", 6_000_000],
  ["bacon", 9_000_000],
  ["cheddar", 5_000_000],
  ["refri", 200_000_000], // R$ 2,00
]);

const book: RecipeBook = {
  products: new Map([
    // X-Burguer: 1 pão, 120 g de carne (com 1,25 de quebra na chapa), 30 g de queijo
    ["xburguer", [{ ingredientId: "pao", netQty: 1, wasteFactor: 1 }, { ingredientId: "carne", netQty: 120, wasteFactor: 1.25 }, { ingredientId: "queijo", netQty: 30, wasteFactor: 1 }]],
    // Combo: X-Burguer + refri (receita própria, repete os ingredientes)
    ["combo", [{ ingredientId: "pao", netQty: 1, wasteFactor: 1 }, { ingredientId: "carne", netQty: 120, wasteFactor: 1.25 }, { ingredientId: "queijo", netQty: 30, wasteFactor: 1 }, { ingredientId: "refri", netQty: 1, wasteFactor: 1 }]],
  ]),
  addons: new Map([
    ["bacon", [{ ingredientId: "bacon", netQty: 20, wasteFactor: 1.1 }]],
    ["cheddar", [{ ingredientId: "cheddar", netQty: 25, wasteFactor: 1 }]],
  ]),
};

const item = (productId: string | null, quantity: number, addons: OrderItemInput["addons"] = []): OrderItemInput => ({ productId, quantity, addons });
const qtyOf = (r: ReturnType<typeof computeOrderConsumption>, id: string) => r.lines.find((l) => l.ingredientId === id)?.qty ?? 0;

describe("computeOrderConsumption", () => {
  it("aplica o fator de correção: 120 g líquidos × 1,25 = 150 g baixados", () => {
    const r = computeOrderConsumption([item("xburguer", 1)], book, COST);
    expect(qtyOf(r, "carne")).toBe(150);
    expect(qtyOf(r, "pao")).toBe(1);
    expect(qtyOf(r, "queijo")).toBe(30);
  });

  it("multiplica pela quantidade do item", () => {
    const r = computeOrderConsumption([item("xburguer", 3)], book, COST);
    expect(qtyOf(r, "carne")).toBe(450);
    expect(qtyOf(r, "pao")).toBe(3);
  });

  it("adicionais baixam seus próprios insumos, por item e por quantidade do adicional", () => {
    const r = computeOrderConsumption([item("xburguer", 2, [{ addonId: "bacon", quantity: 2 }, { addonId: "cheddar", quantity: 1 }])], book, COST);
    // bacon: 2 lanches × 2 porções × 20 g × 1,10 = 88 g ; cheddar: 2 × 1 × 25 = 50 g
    expect(qtyOf(r, "bacon")).toBe(88);
    expect(qtyOf(r, "cheddar")).toBe(50);
  });

  it("pedido composto (lanche + combo + adicionais) soma o mesmo insumo uma vez só", () => {
    const r = computeOrderConsumption(
      [item("xburguer", 1, [{ addonId: "bacon", quantity: 1 }]), item("combo", 2, [{ addonId: "cheddar", quantity: 1 }]), item("xburguer", 1)],
      book,
      COST,
    );
    expect(r.lines.filter((l) => l.ingredientId === "pao")).toHaveLength(1);
    expect(qtyOf(r, "pao")).toBe(1 + 2 + 1);
    expect(qtyOf(r, "carne")).toBe(150 * 4);
    expect(qtyOf(r, "queijo")).toBe(30 * 4);
    expect(qtyOf(r, "refri")).toBe(2);
    expect(qtyOf(r, "bacon")).toBe(22);
    expect(qtyOf(r, "cheddar")).toBe(50);
  });

  it("CMV teórico = soma dos custos de cada insumo baixado", () => {
    const r = computeOrderConsumption([item("xburguer", 1, [{ addonId: "bacon", quantity: 1 }])], book, COST);
    // pão 50 + carne 150×8=1200 + queijo 30×6=180 + bacon 22×9=198
    expect(r.theoreticalCmvCents).toBe(50 + 1200 + 180 + 198);
    expect(r.lines.reduce((s, l) => s + l.costCents, 0)).toBe(r.theoreticalCmvCents);
  });

  it("guarda o custo unitário usado em cada linha (snapshot)", () => {
    const r = computeOrderConsumption([item("xburguer", 1)], book, COST);
    expect(r.lines.find((l) => l.ingredientId === "carne")?.unitCostMicro).toBe(8_000_000);
  });

  it("produto sem ficha ou item sem produto não baixa nada (e não quebra)", () => {
    const r = computeOrderConsumption([item("sem-ficha", 5), item(null, 1, [{ addonId: "inexistente", quantity: 1 }])], book, COST);
    expect(r).toEqual({ lines: [], theoreticalCmvCents: 0 });
  });

  it("adicional sem id (pedido antigo) é ignorado", () => {
    const r = computeOrderConsumption([item("xburguer", 1, [{ quantity: 1 }])], book, COST);
    expect(qtyOf(r, "carne")).toBe(150);
  });

  it("insumo sem custo médio baixa estoque com custo zero", () => {
    const r = computeOrderConsumption([item("xburguer", 1)], book, new Map());
    expect(qtyOf(r, "carne")).toBe(150);
    expect(r.theoreticalCmvCents).toBe(0);
  });

  it("arredonda a quantidade final uma vez por insumo (sem erro de float)", () => {
    const b: RecipeBook = { products: new Map([["p", [{ ingredientId: "carne", netQty: 33, wasteFactor: 1.1 }]]]), addons: new Map() };
    // 33 × 1,1 = 36,3 -> 36 por unidade; 10 unidades = 363, não 360
    expect(qtyOf(computeOrderConsumption([item("p", 10)], b, COST), "carne")).toBe(363);
  });

  it("quantidade 0 ou negativa não gera baixa", () => {
    expect(computeOrderConsumption([item("xburguer", 0)], book, COST).lines).toEqual([]);
  });
});

describe("buildCancelReversal (estorno no cancelamento)", () => {
  it("devolve exatamente o que saiu, com o mesmo custo", () => {
    const out = computeOrderConsumption([item("combo", 1, [{ addonId: "bacon", quantity: 1 }])], book, COST);
    const rows = out.lines.map((l) => ({ ingredientId: l.ingredientId, qtyBaseUnit: -l.qty, unitCostMicro: l.unitCostMicro, totalCostCents: l.costCents }));
    const back = buildCancelReversal(rows);
    expect(back).toHaveLength(rows.length);
    for (const b of back) {
      const o = rows.find((r) => r.ingredientId === b.ingredientId)!;
      expect(b.qtyBaseUnit).toBe(-o.qtyBaseUnit);
      expect(b.totalCostCents).toBe(o.totalCostCents);
      expect(b.unitCostMicro).toBe(o.unitCostMicro);
    }
    const net = rows.reduce((s, r) => s + r.qtyBaseUnit, 0) + back.reduce((s, r) => s + r.qtyBaseUnit, 0);
    expect(net).toBe(0);
  });

  it("sem baixas anteriores não há o que estornar", () => {
    expect(buildCancelReversal([])).toEqual([]);
  });
});

describe("produto como componente de outro (combo usa a ficha do lanche)", () => {
  const withCombo: RecipeBook = {
    products: new Map<string, RecipeBook["products"] extends ReadonlyMap<string, infer V> ? V : never>([
      ...book.products,
      // Combo Duplo = 2 X-Burguers (pela ficha deles) + refri; nada de repetir carne/pão/queijo
      ["combo-duplo", [{ componentProductId: "xburguer", qty: 2 }, { ingredientId: "refri", netQty: 1, wasteFactor: 1 }]],
      // Família = 2 Combos Duplos (aninhado: combo dentro de combo)
      ["familia", [{ componentProductId: "combo-duplo", qty: 2 }]],
    ]),
    addons: book.addons,
  };

  it("baixa os insumos do lanche pela ficha dele, multiplicado pela quantidade do componente e do pedido", () => {
    const r = computeOrderConsumption([item("combo-duplo", 3)], withCombo, COST);
    expect(qtyOf(r, "pao")).toBe(6); // 3 combos × 2 lanches × 1 pão
    expect(qtyOf(r, "carne")).toBe(3 * 2 * 150); // 120 × 1,25 por lanche
    expect(qtyOf(r, "queijo")).toBe(3 * 2 * 30);
    expect(qtyOf(r, "refri")).toBe(3);
  });

  it("combo dentro de combo (aninhado) multiplica em cadeia", () => {
    const r = computeOrderConsumption([item("familia", 1)], withCombo, COST);
    expect(qtyOf(r, "pao")).toBe(4); // 2 combos × 2 lanches
    expect(qtyOf(r, "refri")).toBe(2);
  });

  it("o mesmo insumo vindo do lanche avulso e do combo soma uma vez só (e arredonda uma vez)", () => {
    const r = computeOrderConsumption([item("xburguer", 1), item("combo-duplo", 1)], withCombo, COST);
    expect(qtyOf(r, "pao")).toBe(3);
    expect(r.lines.filter((l) => l.ingredientId === "pao")).toHaveLength(1);
  });

  it("o CMV do combo é o mesmo que somar os lanches e o refri", () => {
    const combo = computeOrderConsumption([item("combo-duplo", 1)], withCombo, COST);
    const separado = computeOrderConsumption([item("xburguer", 2), item("refri-avulso", 0)], withCombo, COST).theoreticalCmvCents + 200;
    expect(combo.theoreticalCmvCents).toBe(separado);
  });

  it("componente sem ficha não baixa nada nem quebra; adicional de um combo continua valendo", () => {
    const r = computeOrderConsumption([item("combo-fantasma", 1)], { products: new Map([["combo-fantasma", [{ componentProductId: "nao-existe", qty: 1 }]]]), addons: book.addons }, COST);
    expect(r.lines).toEqual([]);
    const withAddon = computeOrderConsumption([item("combo-duplo", 1, [{ addonId: "bacon", quantity: 1 }])], withCombo, COST);
    expect(qtyOf(withAddon, "bacon")).toBe(22);
  });

  it("ciclo nos dados (A contém B, B contém A) não trava: ignora a volta", () => {
    const loop: RecipeBook = {
      products: new Map([
        ["a", [{ componentProductId: "b", qty: 1 }, { ingredientId: "pao", netQty: 1, wasteFactor: 1 }]],
        ["b", [{ componentProductId: "a", qty: 1 }, { ingredientId: "queijo", netQty: 10, wasteFactor: 1 }]],
      ]),
      addons: new Map(),
    };
    const r = computeOrderConsumption([item("a", 1)], loop, COST);
    expect(qtyOf(r, "pao")).toBe(1);
    expect(qtyOf(r, "queijo")).toBe(10);
  });
});
