// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CatalogCategory } from "@/core/schemas/product";

vi.mock("@/lib/track", () => ({ funnelEvent: vi.fn(), trackAddToCart: vi.fn() }));
vi.mock("@/components/analytics/funnel-visit", () => ({ FunnelVisit: () => null }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("./product-modal", () => ({ ProductModal: () => null }));

import { CartProvider } from "./cart-provider";
import { DigitalBoardingPass } from "./digital-boarding-pass";
import { HeroSyncProvider } from "./hero-sync";
import { Menu } from "./menu";
import { MENU_CATEGORY_EVENT, MENU_SEARCH_EVENT, quickCategories } from "./menu-bridge";
import { OverlayProvider } from "./overlay-context";

afterEach(cleanup);

const product = (id: string, name: string) => ({ id, name, description: "", priceCents: 1000, imageUrl: null, isAvailable: true, addonGroups: [] }) as unknown as CatalogCategory["products"][number];
const categories = [
  { id: "c1", name: "Cafés", products: [product("p1", "Espresso")] },
  { id: "c0", name: "Vazia", products: [] },
  { id: "c2", name: "Assados", products: [product("p2", "Pão de queijo")] },
] as unknown as CatalogCategory[];

describe("quickCategories", () => {
  it("pega as primeiras categorias que têm produtos", () => {
    expect(quickCategories(categories)).toEqual([
      { id: "c1", name: "Cafés" },
      { id: "c2", name: "Assados" },
    ]);
    expect(quickCategories(categories, 1)).toHaveLength(1);
  });
});

const wrapPass = (props: Record<string, unknown>) =>
  createElement(CartProvider, { tenantId: "t1", children: createElement(OverlayProvider, { children: createElement(HeroSyncProvider, { children: createElement(DigitalBoardingPass, { cards: [], storeOpen: true, ...props } as never) }) }) });

describe("Widget de busca rápida no cartão do hero", () => {
  it("troca a rota por busca + atalhos, mantém Entrega/Retirada e o botão, sem 'Pedir este destino'", () => {
    render(wrapPass({ route: { originCode: "ADL", originLabel: "Armazém" }, quickOrder: quickCategories(categories) }));
    expect(screen.queryByText("ADL")).toBeNull();
    expect(screen.getByPlaceholderText("Buscar café, lanche, kombucha...")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cafés" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Entrega" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Retirada" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Explorar Cardápio" }).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Pedir este destino/)).toBeNull();
  });

  it("digitar e atalho disparam os eventos para o cardápio", () => {
    render(wrapPass({ quickOrder: quickCategories(categories) }));
    const search = vi.fn();
    const category = vi.fn();
    window.addEventListener(MENU_SEARCH_EVENT, (e) => search((e as CustomEvent).detail));
    window.addEventListener(MENU_CATEGORY_EVENT, (e) => category((e as CustomEvent).detail));
    fireEvent.change(screen.getByPlaceholderText("Buscar café, lanche, kombucha..."), { target: { value: "esp" } });
    expect(search).toHaveBeenLastCalledWith("esp");
    fireEvent.click(screen.getByRole("button", { name: "Assados" }));
    expect(category).toHaveBeenCalledWith("c2");
  });

  it("sem quickOrder (Passaporte) o bilhete de rota segue igual", () => {
    render(wrapPass({}));
    expect(screen.getByText("MGA")).toBeTruthy();
    expect(screen.queryByPlaceholderText("Buscar café, lanche, kombucha...")).toBeNull();
  });
});

describe("Menu reage ao widget do hero", () => {
  it("o evento de busca filtra os produtos", () => {
    const wrap = (children: ReactNode) => createElement(CartProvider, { tenantId: "t1", children: createElement(OverlayProvider, { children }) });
    render(wrap(createElement(Menu, { categories, storeOpen: true, belowFold: true, compactHero: true })));
    expect(screen.getByText("Pão de queijo")).toBeTruthy();
    act(() => {
      window.dispatchEvent(new CustomEvent(MENU_SEARCH_EVENT, { detail: "espresso" }));
    });
    expect(screen.getByText("Espresso")).toBeTruthy();
    expect(screen.queryByText("Pão de queijo")).toBeNull();
  });
});

describe("Cartão desenhado do carrossel", () => {
  it("showStamps: false tira o PROVADO e o carimbo redondo; o padrão mantém", async () => {
    const { PassportCarousel } = await import("./passport-carousel");
    const dest = { id: "d1", code: "CAF", city: "Cafés", cardTitle: "Cafés", accent: "#8FA876", stamp: { top: "A", middle: "CAFÉS", bottom: "B" } };
    const card = (showStamps?: boolean) => [{ destination: dest, dish: "Café", imageUrl: null, product: null, artworkUrl: null, brand: { word: "Armazém", stampTop: "ARMAZÉM", stampBottom: "DONA LUIZA", showStamps } }];
    const wrapCar = (cards: unknown) => createElement(CartProvider, { tenantId: "t1", children: createElement(OverlayProvider, { children: createElement(HeroSyncProvider, { children: createElement(PassportCarousel, { cards } as never) }) }) });
    const { container, rerender } = render(wrapCar(card(true)));
    const withStamps = container.querySelectorAll("svg").length;
    rerender(wrapCar(card(false)));
    expect(container.querySelectorAll("svg").length).toBeLessThan(withStamps);
  });
});

describe("Leque com poucos cartões (anel virtual)", () => {
  it("ringOf duplica abaixo de 6 e não mexe em 1 ou 6+", async () => {
    const { ringOf } = await import("./passport-carousel");
    expect(ringOf([1, 2, 3])).toEqual([1, 2, 3, 1, 2, 3]);
    expect(ringOf([1, 2, 3, 4])).toHaveLength(8);
    expect(ringOf([1])).toEqual([1]);
    expect(ringOf([1, 2, 3, 4, 5, 6])).toHaveLength(6);
  });

  it("3 cartões: 6 elementos montados, o que sai vai para trás (opacity-0) e nunca salta de lado; 3 pontos", async () => {
    window.matchMedia = ((q: string) => ({ matches: true, media: q, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
    const { PassportCarousel } = await import("./passport-carousel");
    const mk = (id: string) => ({ destination: { id, code: id, city: id, cardTitle: id, accent: "#fff", stamp: { top: "A", middle: id, bottom: "B" } }, dish: id, imageUrl: null, product: null, artworkUrl: null });
    const cards = [mk("a"), mk("b"), mk("c")];
    render(createElement(CartProvider, { tenantId: "t1", children: createElement(OverlayProvider, { children: createElement(HeroSyncProvider, { children: createElement(PassportCarousel, { cards } as never) }) }) }));
    const nodes = () => Array.from(document.querySelectorAll('[role="button"][aria-label]')).filter((n) => /destino|Ver lanches|Trazer/.test(n.getAttribute("aria-label") ?? "") && n.className.includes("absolute"));
    expect(nodes()).toHaveLength(6);
    const before = nodes();
    const leftBefore = before.findIndex((n) => n.className.includes("-translate-x-[75%]"));
    fireEvent.click(screen.getByLabelText("Próximo destino"));
    const after = nodes();
    expect(after).toHaveLength(6);
    // o mesmo elemento que estava à esquerda agora está escondido, não à direita
    expect(after[leftBefore].className).toContain("opacity-0");
    expect(after[leftBefore].className).not.toContain("translate-x-[75%] ");
    expect(document.querySelectorAll(".rounded-full").length).toBeGreaterThanOrEqual(3);
  });
});
