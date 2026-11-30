import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { buildPreviewMenu } from "@/core/menu/preview";
import type { CatalogProduct } from "@/core/schemas/product";

import { MenuPhonePreview } from "./menu-phone-preview";

const store = { name: "Loja Teste", logoUrl: null, flagship: false };

const p = (id: string, name: string, over: Partial<CatalogProduct> = {}): CatalogProduct => ({
  id, categoryId: "c", name, description: "Descrição " + name, priceCents: 3590, imageUrl: null,
  isAvailable: true, isFeatured: false, sortOrder: 0, addonGroups: [], ...over,
});

const menu = buildPreviewMenu([
  { id: "c1", name: "Lanches", sortOrder: 1, isActive: true, products: [p("1", "X-Burger"), p("2", "X-Pausado", { isAvailable: false })] },
  { id: "c2", name: "Bebidas", sortOrder: 2, isActive: true, products: [p("3", "Suco")] },
  { id: "c3", name: "Oculta", sortOrder: 3, isActive: false, products: [p("4", "Fantasma")] },
]);

const render = (selected?: string) =>
  renderToStaticMarkup(createElement(MenuPhonePreview, { store, categories: menu, selectedCategoryId: selected }));

describe("MenuPhonePreview (layout mobile do site)", () => {
  it("mostra só categorias ativas; produto pausado aparece como Esgotado, como na loja", () => {
    const html = render();
    expect(html).toContain("X-Burger");
    expect(html).toContain("Suco");
    expect(html).toContain("X-Pausado");
    expect(html).toContain("Esgotado");
    expect(html).not.toContain("Fantasma");
    expect(html).not.toContain("Oculta");
  });

  it("usa o mesmo cartão do site: preço formatado, descrição e botão de adicionar", () => {
    const html = render();
    expect(html).toMatch(/R\$\s?35,90/);
    expect(html).toContain("Descrição X-Burger");
    expect(html).toContain("rounded-2xl border border-slate-200/80 bg-white p-3");
    expect(html).toContain("bg-[#F59E0B]");
  });

  it("tem cabeçalho com o nome da loja, barra de categorias e barra inferior do celular", () => {
    const html = render();
    expect(html).toContain("Loja Teste");
    expect(html).toContain("border-amber-500 bg-amber-50");
    expect(html).toContain("Cardápio");
    expect(html).toContain("Pedidos");
    expect(html).not.toContain("Passaporte");
    expect(html).not.toContain("Milhas");
  });

  it("aba de fidelidade só com marketing ligado, com o nome e o ícone da loja", () => {
    const loyalty = { name: "Pontos Zé", unitLabel: "pontos", mode: "POINTS" as const, icon: "star" as const };
    const on = renderToStaticMarkup(createElement(MenuPhonePreview, { store: { ...store, loyalty, marketing: true }, categories: menu }));
    expect(on).toContain("Pontos Zé");
    const off = renderToStaticMarkup(createElement(MenuPhonePreview, { store: { ...store, loyalty, marketing: false }, categories: menu }));
    expect(off).not.toContain("Pontos Zé");
    expect(off).toContain("Pedidos");
  });

  it("marca a categoria escolhida na barra de categorias", () => {
    const html = render("c2");
    const active = html.indexOf("border-amber-500 bg-amber-50");
    expect(html.slice(active, active + 200)).toContain("Bebidas");
  });

  it("cardápio vazio mostra o aviso do site", () => {
    const html = renderToStaticMarkup(createElement(MenuPhonePreview, { store, categories: [] }));
    expect(html).toContain("O cardápio está sendo atualizado");
  });
});
