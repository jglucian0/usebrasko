import { describe, expect, it } from "vitest";

import type { CatalogCategory, CatalogProduct } from "@/core/schemas/product";

import { featuredLayout, pickFeatured, stepIndex } from "./featured";

function product(id: string, over: Partial<CatalogProduct> = {}): CatalogProduct {
  return {
    id,
    categoryId: "c",
    name: id,
    description: null,
    priceCents: 1000,
    imageUrl: null,
    isAvailable: true,
    isFeatured: false,
    sortOrder: 0,
    addonGroups: [],
    ...over,
  } as CatalogProduct;
}

const category = (id: string, products: CatalogProduct[]) => ({ id, name: id, products }) as unknown as CatalogCategory;

describe("pickFeatured", () => {
  it("devolve só os destacados e disponíveis, na ordem do cardápio", () => {
    const result = pickFeatured([
      category("a", [product("a1", { isFeatured: true }), product("a2"), product("a3", { isFeatured: true, isAvailable: false })]),
      category("b", [product("b1", { isFeatured: true })]),
    ]);
    expect(result.map((p) => p.id)).toEqual(["a1", "b1"]);
  });

  it("sem destaque devolve lista vazia", () => {
    expect(pickFeatured([category("a", [product("a1")])])).toEqual([]);
  });

  it("respeita o limite e não repete produto", () => {
    const many = Array.from({ length: 15 }, (_, i) => product(`p${i}`, { isFeatured: true }));
    expect(pickFeatured([category("a", many)])).toHaveLength(10);
    const dup = product("x", { isFeatured: true });
    expect(pickFeatured([category("a", [dup]), category("b", [dup])])).toHaveLength(1);
    expect(pickFeatured([category("a", many)], 3)).toHaveLength(3);
  });
});

describe("featuredLayout", () => {
  it("até 2 itens não mostra nada", () => {
    expect([0, 1, 2].map(featuredLayout)).toEqual(["hidden", "hidden", "hidden"]);
  });

  it("3 e 4 itens ficam estáticos, lado a lado", () => {
    expect(featuredLayout(3)).toBe("static-3");
    expect(featuredLayout(4)).toBe("static-4");
  });

  it("5 ou mais vira carrossel", () => {
    expect([5, 6, 10].map(featuredLayout)).toEqual(["carousel", "carousel", "carousel"]);
  });
});

describe("stepIndex", () => {
  it("avança e volta um card por clique, sem sair da lista", () => {
    expect(stepIndex(3, 1, 8)).toBe(4);
    expect(stepIndex(3, -1, 8)).toBe(2);
    expect(stepIndex(0, -1, 8)).toBe(0);
    expect(stepIndex(7, 1, 8)).toBe(7);
  });

  it("cliques seguidos acumulam sobre o destino", () => {
    let index = 1;
    for (let i = 0; i < 3; i++) index = stepIndex(index, 1, 8);
    expect(index).toBe(4);
  });
});
