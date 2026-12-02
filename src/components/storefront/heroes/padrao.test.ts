import { describe, expect, it } from "vitest";

import type { CatalogCategory } from "@/core/schemas/product";

import { buildDefaultStoreHero, pickHeroCategories } from "./padrao";

const product = (id: string, image: string | null, isAvailable = true) => ({ id, name: `Item ${id}`, description: null, priceCents: 1000, imageUrl: image, isAvailable, isFeatured: false, sortOrder: 0, addonGroups: [], categoryId: "x" });
const category = (id: string, name: string, products: ReturnType<typeof product>[]) => ({ id, name, products }) as unknown as CatalogCategory;

describe("pickHeroCategories", () => {
  it("até 3, só com produto disponível, preferindo as que já têm foto", () => {
    const cats = [
      category("a", "Sem foto", [product("1", null)]),
      category("b", "Vazia", []),
      category("c", "Esgotada", [product("2", "x.webp", false)]),
      category("d", "Burgers", [product("3", "y.webp")]),
      category("e", "Bebidas", [product("4", "z.webp")]),
      category("f", "Sobremesas", [product("5", null)]),
    ];
    expect(pickHeroCategories(cats).map((c) => c.id)).toEqual(["d", "e", "a"]);
  });
});

describe("buildDefaultStoreHero", () => {
  const cats = [category("b", "Burgers", [product("1", "a.webp")]), category("d", "Bebidas", [product("2", "b.webp")])];

  it("usa o layout do Armazém (pedido rápido, sem aviõezinhos, sem foto de fundo)", () => {
    const h = buildDefaultStoreHero({ name: "Divino Burguer", niche: "HAMBURGUERIA", categories: cats });
    expect(h.quickOrder).toBe(true);
    expect(h.planeTrails).toBe(false);
    expect(h.background).toBeNull();
    expect(h.cardBrand).toMatchObject({ word: "Divino Burguer", showStamps: false });
    expect(h.carouselTitle).toBe("Destaques da Casa");
    expect(h.carouselSubtitle).toBe("(Burgers & Bebidas)");
  });

  it("os cartões e a sugestão do dia vêm das categorias da própria loja", () => {
    const h = buildDefaultStoreHero({ name: "Divino Burguer", niche: "HAMBURGUERIA", categories: cats });
    expect(h.cards?.map((c) => c.productMatch)).toEqual(["Burgers", "Bebidas"]);
    expect(h.cards?.map((c) => c.destination.cardTitle)).toEqual(["BURGERS", "BEBIDAS"]);
    expect(new Set(h.cards?.map((c) => c.destination.id)).size).toBe(2);
    expect(h.quickOrderCategories).toEqual(["burgers", "bebidas"]);
  });

  it("sem nenhuma categoria com produto, sobra um cartão do cardápio (nunca vazio)", () => {
    const h = buildDefaultStoreHero({ name: "Loja Nova", categories: [] });
    expect(h.cards).toHaveLength(1);
    expect(h.cards?.[0].destination.cardTitle).toBe("CARDÁPIO");
    expect(h.carouselSubtitle).toBe("");
    expect(h.quickOrderCategories).toEqual([]);
  });

  it("os textos acompanham o nicho e nenhum cita a Passaporte", () => {
    for (const niche of ["HAMBURGUERIA", "PIZZARIA", "RESTAURANTE", "CAFETERIA"]) {
      const h = buildDefaultStoreHero({ name: "Loja X", niche, categories: cats });
      expect(JSON.stringify(h)).not.toMatch(/passaporte|maringá|embarque|✈/i);
    }
    expect(buildDefaultStoreHero({ name: "X", niche: "PIZZARIA", categories: [] }).headline).toContain("PIZZA");
    expect(buildDefaultStoreHero({ name: "X", niche: "CAFETERIA", categories: [] }).headline).toContain("PAUSA");
    expect(buildDefaultStoreHero({ name: "X", niche: null, categories: [] }).headline).toContain("HAMBÚRGUER");
  });
});
