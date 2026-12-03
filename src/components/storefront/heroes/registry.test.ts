// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PublicTenant } from "@/actions/storefront";

vi.mock("@/lib/track", () => ({ funnelEvent: vi.fn(), trackAddToCart: vi.fn() }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("../product-modal", () => ({ ProductModal: () => null }));

import { CartProvider } from "../cart-provider";
import { Hero } from "../hero";
import { MENU_CATEGORY_EVENT } from "../menu-bridge";
import { OverlayProvider } from "../overlay-context";
import { ARMAZEM_DONA_LUIZA_HERO } from "./armazem-dona-luiza";
import { PASSPORT_HERO_CONTENT } from "./passaporte";
import { heroContentFor } from "./registry";

beforeEach(() => {
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
});
afterEach(cleanup);

describe("heroContentFor", () => {
  it("cada loja tem o conteúdo próprio; a Passaporte nunca muda; loja nova recebe o hero padrão (layout do Armazém)", () => {
    const store = { name: "Divino Burguer", niche: "HAMBURGUERIA", categories: [] };
    expect(heroContentFor("armazemdonaluiza", store)).toBe(ARMAZEM_DONA_LUIZA_HERO);
    expect(heroContentFor("passaporteburguer", store)).toBe(PASSPORT_HERO_CONTENT);
    expect(heroContentFor("outra-passaporte", { ...store, flagship: true })).toBe(PASSPORT_HERO_CONTENT);
    expect(heroContentFor("divinoburguer", store)).not.toBe(PASSPORT_HERO_CONTENT);
    expect(heroContentFor("divinoburguer", store).quickOrder).toBe(true);
    expect(heroContentFor("divinoburguer", store).planeTrails).toBe(false);
    // Sem dados da loja: o hero neutro, nunca o de uma loja específica.
    expect(heroContentFor("loja-qualquer")).not.toBe(PASSPORT_HERO_CONTENT);
    expect(JSON.stringify(heroContentFor(null))).not.toMatch(/passaporte|MGA|Voo/i);
  });

  it("o conteúdo da Passaporte é o hero original, sem alteração", () => {
    expect(PASSPORT_HERO_CONTENT.headline).toBe("O *MUNDO* EM\nCADA *MORDIDA*");
    expect(PASSPORT_HERO_CONTENT.route).toEqual({ originCode: "MGA", originLabel: "Cozinha" });
    expect(PASSPORT_HERO_CONTENT.features.map((f) => f.title)).toEqual(["Voo Direto", "Embarque Imediato", "Receitas Autorais"]);
    expect(PASSPORT_HERO_CONTENT.cards).toBeNull();
  });

  it("os cartões de uma loja têm ids únicos", () => {
    const ids = (ARMAZEM_DONA_LUIZA_HERO.cards ?? []).map((c) => c.destination.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

function renderHero(slug: string, over: Record<string, unknown> = {}) {
  const tenant = {
    slug,
    name: "Loja",
    brand: { flagship: false },
    openingHours: {},
    ...over,
  } as unknown as PublicTenant;
  const categories = [
    {
      id: "c1",
      name: "Cafés",
      products: [{ id: "p1", name: "Cappuccino Armazém", description: null, priceCents: 1500, imageUrl: "https://cdn.x/cap.webp", isAvailable: true, isFeatured: false, sortOrder: 0, addonGroups: [], categoryId: "c1" }],
    },
  ];
  return render(
    createElement(CartProvider, {
      tenantId: "t1",
      children: createElement(OverlayProvider, {
        children: createElement(Hero, { tenant, store: { isOpen: true, reason: "OPEN" }, zones: [], categories: categories as never }),
      }),
    }),
  );
}

describe("Hero em fundo claro (cor de fundo cadastrada pela loja)", () => {
  const light = { surfaceColor: "#FAF6F0", primaryColor: "#3B1F14" };

  it("aplica o contraste escuro no título, no cartão de pedido rápido, no carrossel e nos diferenciais", () => {
    const { container } = renderHero("divinoburguer", light);
    const section = container.querySelector("section")!;
    expect(section.getAttribute("data-surface")).toBe("light");
    expect(section.getAttribute("style")).toContain("--surface-ink: #1F1612");
    expect(section.getAttribute("style")).toContain("--surface-accent: #3B1F14");
    expect(section.className).toContain("bg-[color:var(--surface-bg)]");
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.className).toContain("text-[color:var(--surface-ink)]");
    expect(h1.className).not.toContain("text-white");
    const card = screen.getByTestId("quick-order");
    expect(card.className).toContain("bg-white/95");
    expect(card.className).not.toContain("bg-[#0A162B]");
    expect(screen.getByRole("button", { name: /Adicionar • / }).className).toContain("bg-[color:var(--surface-accent)]");
    expect(screen.getByText("Destaques da Casa").className).toContain("text-[color:var(--surface-ink)]");
    expect(container.innerHTML).toContain("border-stone-200/70");
    expect(screen.queryByTestId("hero-veil")).toBeNull(); // hero padrão não tem foto
  });

  it("com foto de fundo (Armazém com cor clara): véu claro translúcido no lugar do gradiente escuro", () => {
    const { container } = renderHero("armazemdonaluiza", light);
    expect(screen.getByTestId("hero-veil").getAttribute("style")).toContain("rgba(250, 246, 240, 0.88)");
    expect(container.innerHTML).not.toContain("rgba(1,10,40,0.6)");
  });

  it.each([
    ["sem cor de fundo", {}],
    ["fundo escuro", { surfaceColor: "#1E120C", primaryColor: "#3B1F14" }],
  ])("%s: o desenho escuro de sempre", (_label, over) => {
    const { container } = renderHero("armazemdonaluiza", over);
    expect(container.querySelector("section")!.getAttribute("data-surface")).toBeNull();
    expect(screen.getByRole("heading", { level: 1 }).className).toContain("text-white");
    expect(screen.getByTestId("quick-order").className).toContain("bg-[#0A162B]");
    expect(container.innerHTML).toContain("rgba(1,10,40,0.6)");
  });

  it("a Passaporte (marca própria) nunca fica clara, mesmo com cor de fundo salva", () => {
    const { container } = renderHero("passaporteburguer", { ...light, brand: { flagship: true } });
    expect(container.querySelector("section")!.getAttribute("data-surface")).toBeNull();
    expect(screen.getByRole("heading", { level: 1 }).className).toContain("text-white");
    expect(screen.getByText("MGA")).toBeTruthy();
  });
});

describe("Hero lendo o conteúdo da loja", () => {
  it("Passaporte: textos e bilhete originais", () => {
    renderHero("passaporteburguer");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("MUNDO");
    expect(screen.getByText("MGA")).toBeTruthy();
    expect(screen.getAllByText("Voo Direto").length).toBeGreaterThan(0);
  });

  it("Armazém: título, diferenciais, bilhete e cartão ligado ao produto do cardápio", () => {
    renderHero("armazemdonaluiza");
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.textContent).toContain("SABOR ARTESANAL");
    expect(h1.textContent).toContain("EM CADA PAUSA");
    expect(screen.queryByPlaceholderText(/Buscar café, lanche, kombucha/)).toBeNull();
    expect(screen.getByTestId("quick-order").textContent).toContain("Cappuccino Armazém");
    expect(screen.getByRole("button", { name: /Adicionar • R\$\s?15,00/ })).toBeTruthy();
    expect(screen.queryByText("ADL")).toBeNull();
    expect(screen.getAllByText("Feito na Hora").length).toBeGreaterThan(0);
    expect(screen.queryByText("MGA")).toBeNull();
    expect(screen.queryAllByText("Voo Direto")).toHaveLength(0);
  });

  it("Loja nova (hero padrão): layout do Armazém com o nome, o nicho e o cardápio da própria loja, sem nada da Passaporte", () => {
    const { container } = renderHero("divinoburguer");
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.textContent).toContain("HAMBÚRGUER ARTESANAL");
    expect(screen.getByTestId("quick-order").textContent).toContain("Cappuccino Armazém"); // o produto do cardápio dela
    expect(screen.getByRole("button", { name: /Adicionar • / })).toBeTruthy();
    expect(screen.queryByRole("radio", { name: "Entrega" })).toBeNull();
    expect(screen.queryByText("MGA")).toBeNull();
    expect(screen.queryAllByText("Voo Direto")).toHaveLength(0);
    expect(screen.getAllByText("Feito na Hora").length).toBeGreaterThan(0);
    expect(container.querySelector("img[srcset]")).toBeNull(); // sem foto de fundo: as cores vêm do tema
    expect(container.textContent ?? "").not.toMatch(/passaporte/i);
  });

  it("Armazém: clicar no cartão central leva à âncora da categoria no cardápio", () => {
    renderHero("armazemdonaluiza");
    const heard: string[] = [];
    window.addEventListener(MENU_CATEGORY_EVENT, (e) => heard.push((e as CustomEvent<string>).detail));
    fireEvent.click(screen.getByRole("button", { name: "Ver lanches de CAFÉS" }));
    expect(heard).toEqual(["c1"]);
  });
});
