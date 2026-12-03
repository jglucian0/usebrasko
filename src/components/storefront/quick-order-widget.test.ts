// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CatalogCategory } from "@/core/schemas/product";

vi.mock("@/lib/track", () => ({ funnelEvent: vi.fn(), trackAddToCart: vi.fn() }));
vi.mock("@/lib/smooth-scroll", () => ({ scrollToElement: vi.fn(), centerInContainer: vi.fn() }));
vi.mock("@/components/analytics/funnel-visit", () => ({ FunnelVisit: () => null }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("./product-modal", async () => {
  const { createElement: h } = await import("react");
  return { ProductModal: (p: { product: { name: string } }) => h("div", { "data-testid": "product-modal" }, p.product.name) };
});

import { CartProvider, useCart } from "./cart-provider";
import { DigitalBoardingPass } from "./digital-boarding-pass";
import { HeroSyncProvider } from "./hero-sync";
import { Menu } from "./menu";
import { MENU_SEARCH_EVENT, pickDailyItem, pickQuickOrderItem, quickCategories, quickOrderCandidates } from "./menu-bridge";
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

describe("pickQuickOrderItem", () => {
  const withImage = { ...product("p9", "Com foto"), imageUrl: "https://cdn.x/a.webp" };
  const unavailable = { ...product("p8", "Esgotado"), isAvailable: false, imageUrl: "https://cdn.x/b.webp" };
  const cats = (products: unknown[]) => [{ id: "c1", name: "Cafés", products }] as unknown as CatalogCategory[];

  it("prefere o primeiro disponível com foto, mesmo depois de um sem foto", () => {
    expect(pickQuickOrderItem(cats([product("p1", "Sem foto"), withImage]))?.product.id).toBe("p9");
  });
  it("sem nenhuma foto, pega o primeiro disponível; ignora indisponíveis", () => {
    expect(pickQuickOrderItem(cats([unavailable, product("p1", "Espresso")]))?.product.id).toBe("p1");
  });
  it("catálogo vazio ou todo indisponível: nulo", () => {
    expect(pickQuickOrderItem([])).toBeNull();
    expect(pickQuickOrderItem(cats([unavailable]))).toBeNull();
  });
});

describe("Pedido Rápido no cartão do hero", () => {
  const item = { product: { ...product("p1", "Cappuccino Armazém"), priceCents: 1590 }, categoryName: "Cafés" };

  it("mostra selo, nome, categoria e preço; some a busca, as pílulas e o Explorar Cardápio", () => {
    const { container } = render(wrapPass({ quickOrder: { item } }));
    const box = screen.getByTestId("quick-order");
    expect(within(box).getByText("Sugestão da casa")).toBeTruthy();
    expect(within(box).getByText("Cappuccino Armazém")).toBeTruthy();
    expect(within(box).getByText("Cafés")).toBeTruthy();
    expect(screen.getByTestId("quick-order-price").textContent).toMatch(/R\$\s?15,90/);
    // O seletor Entrega | Retirada era só visual (não decide nada no checkout): saiu do cartão.
    expect(screen.queryByRole("radio", { name: "Entrega" })).toBeNull();
    expect(screen.queryByRole("radio", { name: "Retirada" })).toBeNull();
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(screen.getByRole("button", { name: /Adicionar • / })).toBeTruthy();
    expect(container.querySelector('input[type="search"], input[type="text"]')).toBeNull();
    expect(screen.queryByPlaceholderText(/Buscar café, lanche, kombucha/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Explorar Cardápio" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Assados" })).toBeNull();
    expect(screen.queryByText(/Pedir este destino/)).toBeNull();
    expect(screen.queryByText("MGA")).toBeNull();
  });

  it("cartão compacto no celular: selo e preço na mesma linha, nome e categoria juntos, quantidade e Adicionar lado a lado", () => {
    render(wrapPass({ quickOrder: { item } }));
    const box = screen.getByTestId("quick-order");
    const badge = within(box).getByText("Sugestão da casa");
    const price = screen.getByTestId("quick-order-price");
    expect(badge.parentElement).toBe(price.parentElement); // topo: selo + preço
    const name = within(box).getByText("Cappuccino Armazém");
    expect(name.parentElement).toBe(within(box).getByText("Cafés").parentElement); // meio: nome • categoria
    const add = screen.getByRole("button", { name: /Adicionar • / });
    expect(add.parentElement).toBe(screen.getByRole("button", { name: "Aumentar quantidade" }).parentElement?.parentElement); // base: − 1 + e Adicionar
    expect(box.innerHTML).toContain("p-3.5");
    expect(box.innerHTML).toContain("md:p-5");
  });

  it("+/- recalcula o total no botão (mínimo 1)", () => {
    render(wrapPass({ quickOrder: { item } }));
    expect(screen.getByRole("button", { name: /Adicionar • R\$\s?15,90/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Aumentar quantidade" }));
    fireEvent.click(screen.getByRole("button", { name: "Aumentar quantidade" }));
    expect(screen.getByTestId("quick-order-qty").textContent).toBe("3");
    expect(screen.getByRole("button", { name: /Adicionar • R\$\s?47,70/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Diminuir quantidade" }));
    expect(screen.getByRole("button", { name: /Adicionar • R\$\s?31,80/ })).toBeTruthy();
    expect((screen.getByRole("button", { name: "Diminuir quantidade" }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Diminuir quantidade" }));
    expect((screen.getByRole("button", { name: "Diminuir quantidade" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("Adicionar põe a quantidade na sacola e mostra Adicionado ✓", () => {
    const lines: unknown[] = [];
    const Spy = () => {
      lines.push(useCart().count);
      return null;
    };
    render(
      createElement(CartProvider, {
        tenantId: "t1",
        children: createElement(OverlayProvider, {
          children: createElement(HeroSyncProvider, {
            children: createElement("div", null, createElement(DigitalBoardingPass, { cards: [], storeOpen: true, quickOrder: { item } }), createElement(Spy)),
          }),
        }),
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Aumentar quantidade" }));
    fireEvent.click(screen.getByRole("button", { name: /Adicionar • / }));
    expect(screen.getByRole("button", { name: "Adicionado ✓" })).toBeTruthy();
    expect(lines.at(-1)).toBe(2);
    expect(screen.queryByTestId("product-modal")).toBeNull();
  });

  it("complemento obrigatório ou loja fechada abre o modal em vez de adicionar", () => {
    const required = { id: "g1", name: "Calda", minSelections: 1, maxSelections: 1, addons: [{ id: "a1", name: "Chocolate", priceCents: 0 }] };
    const withGroup = { product: { ...item.product, addonGroups: [required] }, categoryName: "Cafés" } as never;
    const { unmount } = render(wrapPass({ quickOrder: { item: withGroup } }));
    fireEvent.click(screen.getByRole("button", { name: /Adicionar • / }));
    expect(screen.getByTestId("product-modal").textContent).toBe("Cappuccino Armazém");
    unmount();

    render(wrapPass({ storeOpen: false, quickOrder: { item } }));
    fireEvent.click(screen.getByRole("button", { name: /Adicionar • / }));
    expect(screen.getByTestId("product-modal")).toBeTruthy();
  });

  it("'Ver cardápio →' rola até a lista de produtos", async () => {
    const scroll = (await import("@/lib/smooth-scroll")) as unknown as { scrollToElement: ReturnType<typeof vi.fn> };
    render(wrapPass({ quickOrder: { item } }));
    fireEvent.click(screen.getByRole("button", { name: "Ver cardápio →" }));
    expect(scroll.scrollToElement).toHaveBeenCalled();
  });

  it("sem produto no catálogo: só o Ver Cardápio Completo, sem seletor e nunca a busca", () => {
    const { container } = render(wrapPass({ quickOrder: { item: null } }));
    expect(screen.queryByText("Sugestão da casa")).toBeNull();
    expect(screen.queryByRole("radio", { name: "Entrega" })).toBeNull();
    expect(screen.getByRole("button", { name: "Ver Cardápio Completo" })).toBeTruthy();
    expect(container.querySelector("input")).toBeNull();
  });

  it("sem quickOrder (Passaporte) o bilhete de rota segue igual", () => {
    render(wrapPass({ route: { originCode: "MGA", originLabel: "Cozinha" } }));
    expect(screen.getByText("MGA")).toBeTruthy();
    expect(screen.queryByTestId("quick-order")).toBeNull();
    expect(screen.queryByPlaceholderText(/Buscar café, lanche, kombucha/)).toBeNull();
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

describe("Sugestão da casa do dia", () => {
  const mk = (id: string, img = true) => ({ ...product(id, `Item ${id}`), imageUrl: img ? `https://cdn.x/${id}.webp` : null });
  const cats = [
    { id: "c1", name: "Café", products: [mk("a"), mk("b")] },
    { id: "c2", name: "Assados", products: [mk("c"), { ...mk("d"), isAvailable: false }] },
    { id: "c3", name: "Kombuchas", products: [mk("k")] },
  ] as unknown as CatalogCategory[];

  it("só entram cafés e assados disponíveis (sem acento/caixa); kombucha fica de fora", () => {
    expect(quickOrderCandidates(cats, ["cafe", "assad"]).map((i) => i.product.id)).toEqual(["a", "b", "c"]);
  });
  it("prefere os com foto; sem nenhum com foto usa todos", () => {
    const mixed = [{ id: "c1", name: "Cafés", products: [mk("a", false), mk("b")] }] as unknown as CatalogCategory[];
    expect(quickOrderCandidates(mixed, ["cafe"]).map((i) => i.product.id)).toEqual(["b"]);
    const none = [{ id: "c1", name: "Cafés", products: [mk("a", false)] }] as unknown as CatalogCategory[];
    expect(quickOrderCandidates(none, ["cafe"]).map((i) => i.product.id)).toEqual(["a"]);
  });
  it("gira um por dia, sem repetir o de ontem, e é o mesmo o dia inteiro", () => {
    const items = quickOrderCandidates(cats, ["cafe", "assad"]);
    const ids = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"].map((d) => pickDailyItem(items, d)?.product.id);
    expect(new Set(ids.slice(0, 3)).size).toBe(3);
    expect(ids[3]).toBe(ids[0]);
    expect(pickDailyItem(items, "2026-12-01")).toBe(pickDailyItem(items, "2026-12-01"));
    expect(pickDailyItem([], "2026-12-01")).toBeNull();
  });
  it("o cartão mostra a sugestão do dia entre os candidatos", () => {
    const items = quickOrderCandidates(cats, ["cafe", "assad"]);
    render(wrapPass({ quickOrder: { item: items[0], candidates: items } }));
    const box = screen.getByTestId("quick-order");
    expect(items.map((i) => i.product.name).some((n) => box.textContent?.includes(n))).toBe(true);
    expect(box.textContent).not.toContain("Item k");
  });
});
