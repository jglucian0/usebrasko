import { describe, expect, it } from "vitest";

import { normalizeName } from "./armazem-dona-luiza";
import { ADDON_GROUP, ADDON_PRODUCT_NAMES, DIVINO_ADDONS, DIVINO_MENU, planDivinoSeed, productsMissingAddons } from "./divino-burguer";

const items = DIVINO_MENU.flatMap((c) => c.items);

describe("dados do cardápio da Divino Burguer", () => {
  it("dez categorias, na ordem pedida, com as quantidades da lista", () => {
    expect(DIVINO_MENU.map((c) => [c.name, c.items.length, c.withAddons])).toEqual([
      ["Combos", 7, true],
      ["Burgers Artesanais", 17, true],
      ["Hot Dogs Artesanais", 12, true],
      ["Porções e Acompanhamentos", 3, false],
      ["Linha Fit (Low Carb)", 3, true],
      ["Linha Kids", 8, true],
      ["Omeletes Tamagoyaki", 3, true],
      ["Bebidas Não Alcoólicas", 28, false],
      ["Sobremesas e Doces", 15, false],
      ["Carta de Vinhos (+18)", 5, false],
    ]);
    expect(items).toHaveLength(101);
  });

  it("preços inteiros positivos, descrições preenchidas e nenhum nome repetido", () => {
    for (const i of items) {
      expect(Number.isInteger(i.priceCents) && i.priceCents > 0, i.name).toBe(true);
      expect(i.description.length > 0 && i.description === i.description.trim(), i.name).toBe(true);
    }
    expect(new Set(items.map((i) => normalizeName(i.name))).size).toBe(items.length);
  });

  it("quinze adicionais, todos selecionáveis juntos", () => {
    expect(DIVINO_ADDONS).toHaveLength(15);
    expect(ADDON_GROUP.maxSelections).toBe(15);
    expect(DIVINO_ADDONS.reduce((n, a) => n + a.priceCents, 0)).toBe(11300);
  });
});

describe("planDivinoSeed e adicionais", () => {
  it("loja vazia: cria tudo em ordem, com descrição", () => {
    const plan = planDivinoSeed([], []);
    expect(plan.newCategoryCount).toBe(10);
    expect(plan.newProductCount).toBe(101);
    expect(plan.categories.map((c) => c.sortOrder)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(plan.categories.every((c) => c.products.every((p) => p.description))).toBe(true);
  });

  it("o grupo vai só para os produtos das categorias marcadas, e não repete", () => {
    expect(ADDON_PRODUCT_NAMES.size).toBe(50);
    const store = items.map((i, n) => ({ id: `p${n}`, name: i.name }));
    const missing = productsMissingAddons(store, []);
    expect(missing).toHaveLength(50);
    expect(productsMissingAddons(store, missing.map((p) => ({ productId: p.id, name: ADDON_GROUP.name })))).toEqual([]);
  });
});
