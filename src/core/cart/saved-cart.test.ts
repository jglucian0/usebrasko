import { describe, expect, it } from "vitest";

import type { CatalogProduct } from "../schemas/product";
import { describeCartForTemplate, restoreSavedCart } from "./saved-cart";

const product = (over: Partial<CatalogProduct> & { id: string }): CatalogProduct => ({
  categoryId: "c",
  name: "Burger",
  description: null,
  priceCents: 3000,
  imageUrl: null,
  isAvailable: true,
  isFeatured: false,
  sortOrder: 0,
  addonGroups: [],
  ...over,
});

const group = (id: string, minSelections: number, addons: { id: string; ok?: boolean }[]) => ({
  id,
  name: "g",
  minSelections,
  maxSelections: 3,
  sortOrder: 0,
  addons: addons.map((a) => ({ id: a.id, name: `add-${a.id}`, priceCents: 200, maxQuantity: 2, isAvailable: a.ok ?? true })),
});

describe("restoreSavedCart", () => {
  it("devolve o carrinho como foi deixado, a preço atual", () => {
    const catalog = [product({ id: "p1", name: "Tokyo", priceCents: 3500, addonGroups: [group("g1", 0, [{ id: "a1" }])] })];
    const r = restoreSavedCart([{ productId: "p1", name: "Tokyo", quantity: 2, addons: [{ addonId: "a1", quantity: 1 }], note: "sem cebola" }], catalog);
    expect(r.dropped).toEqual([]);
    expect(r.lines).toEqual([
      {
        productId: "p1",
        name: "Tokyo",
        imageUrl: null,
        unitPriceCents: 3500,
        quantity: 2,
        addons: [{ addonId: "a1", name: "add-a1", priceCents: 200, quantity: 1 }],
        note: "sem cebola",
      },
    ]);
  });

  it("tira item indisponível ou que saiu do cardápio e avisa o nome", () => {
    const catalog = [product({ id: "p1", isAvailable: false })];
    const r = restoreSavedCart(
      [
        { productId: "p1", name: "Esgotado", quantity: 1, addons: [] },
        { productId: "p2", name: "Sumiu", quantity: 1, addons: [] },
      ],
      catalog,
    );
    expect(r.lines).toEqual([]);
    expect(r.dropped).toEqual(["Esgotado", "Sumiu"]);
  });

  it("tira adicional indisponível e marca como ajustado", () => {
    const catalog = [product({ id: "p1", addonGroups: [group("g1", 0, [{ id: "a1", ok: false }, { id: "a2" }])] })];
    const r = restoreSavedCart([{ productId: "p1", name: "B", quantity: 1, addons: [{ addonId: "a1", quantity: 1 }, { addonId: "a2", quantity: 1 }] }], catalog);
    expect(r.lines[0].addons.map((a) => a.addonId)).toEqual(["a2"]);
    expect(r.adjusted).toBe(true);
  });

  it("descarta o item que ficaria sem um adicional obrigatório", () => {
    const catalog = [product({ id: "p1", addonGroups: [group("g1", 1, [{ id: "a1", ok: false }])] })];
    const r = restoreSavedCart([{ productId: "p1", name: "Combo", quantity: 1, addons: [{ addonId: "a1", quantity: 1 }] }], catalog);
    expect(r.lines).toEqual([]);
    expect(r.dropped).toEqual(["Combo"]);
  });

  it("limita a quantidade do adicional ao máximo atual", () => {
    const catalog = [product({ id: "p1", addonGroups: [group("g1", 0, [{ id: "a1" }])] })];
    const r = restoreSavedCart([{ productId: "p1", name: "B", quantity: 1, addons: [{ addonId: "a1", quantity: 9 }] }], catalog);
    expect(r.lines[0].addons[0].quantity).toBe(2);
  });
});

describe("describeCartForTemplate", () => {
  it("1, 2, 3 itens e mais de 3", () => {
    expect(describeCartForTemplate([{ name: "Tokyo", quantity: 1 }])).toBe("Tokyo");
    expect(describeCartForTemplate([{ name: "Tokyo", quantity: 2 }])).toBe("2x Tokyo");
    expect(
      describeCartForTemplate([
        { name: "Tokyo", quantity: 1 },
        { name: "Coca", quantity: 2 },
      ]),
    ).toBe("Tokyo e 2x Coca");
    expect(
      describeCartForTemplate([
        { name: "A", quantity: 1 },
        { name: "B", quantity: 1 },
        { name: "C", quantity: 1 },
        { name: "D", quantity: 1 },
        { name: "E", quantity: 1 },
      ]),
    ).toBe("A, B e mais 3 itens");
  });

  it("não deixa quebra de linha nem espaços em sequência (a Meta recusa)", () => {
    const text = describeCartForTemplate([{ name: "Tokyo\n   Burger", quantity: 1 }]);
    expect(text).toBe("Tokyo Burger");
  });
});
