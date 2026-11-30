import { describe, expect, it } from "vitest";

import type { CatalogProduct } from "@/core/schemas/product";

import { buildPreviewMenu, moveCategory } from "./preview";

const product = (id: string, over: Partial<CatalogProduct> = {}): CatalogProduct => ({
  id,
  categoryId: "c",
  name: `Produto ${id}`,
  description: null,
  priceCents: 1000,
  imageUrl: null,
  isAvailable: true,
  isFeatured: false,
  sortOrder: 0,
  addonGroups: [],
  ...over,
});

const category = (id: string, over: { isActive?: boolean; sortOrder?: number; products?: CatalogProduct[] } = {}) => ({
  id,
  name: `Cat ${id}`,
  sortOrder: over.sortOrder ?? 0,
  isActive: over.isActive ?? true,
  products: over.products ?? [product(`${id}-1`)],
});

describe("buildPreviewMenu", () => {
  it("esconde categoria inativa", () => {
    const menu = buildPreviewMenu([category("a"), category("b", { isActive: false })]);
    expect(menu.map((c) => c.id)).toEqual(["a"]);
  });

  it("mantém produto pausado (a loja o mostra como Esgotado) e esconde categoria sem produtos", () => {
    const menu = buildPreviewMenu([
      category("a", { products: [product("p1"), product("p2", { isAvailable: false })] }),
      category("b", { products: [] }),
    ]);
    expect(menu).toHaveLength(1);
    expect(menu[0].products.map((p) => p.id)).toEqual(["p1", "p2"]);
  });

  it("respeita a ordem de categorias e produtos sem alterar a entrada", () => {
    const input = [
      category("b", { sortOrder: 2, products: [product("p2", { sortOrder: 2 }), product("p1", { sortOrder: 1 })] }),
      category("a", { sortOrder: 1 }),
    ];
    const menu = buildPreviewMenu(input);
    expect(menu.map((c) => c.id)).toEqual(["a", "b"]);
    expect(menu[1].products.map((p) => p.id)).toEqual(["p1", "p2"]);
    expect(input[0].id).toBe("b");
  });

  it("cardápio sem nada ativo devolve lista vazia", () => {
    expect(buildPreviewMenu([])).toEqual([]);
  });
});

describe("moveCategory", () => {
  const items = [{ id: "a" }, { id: "b" }, { id: "c" }];
  it("troca com o vizinho", () => {
    expect(moveCategory(items, "b", -1)?.map((i) => i.id)).toEqual(["b", "a", "c"]);
    expect(moveCategory(items, "b", 1)?.map((i) => i.id)).toEqual(["a", "c", "b"]);
  });
  it("devolve null nas pontas ou com id desconhecido", () => {
    expect(moveCategory(items, "a", -1)).toBeNull();
    expect(moveCategory(items, "c", 1)).toBeNull();
    expect(moveCategory(items, "x", 1)).toBeNull();
  });
});
