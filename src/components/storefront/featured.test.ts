import { describe, expect, it } from "vitest";

import type { CatalogCategory, CatalogProduct } from "@/core/schemas/product";

import { pickFeatured } from "./featured";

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
