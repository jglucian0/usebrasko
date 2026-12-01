// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PublicTenant } from "@/actions/storefront";
import { buildStoreBrand } from "@/core/brand/store-brand";
import type { CatalogCategory, CatalogProduct } from "@/core/schemas/product";
import type { OpeningHours } from "@/core/store/opening-hours";

vi.mock("@/lib/track", () => ({ funnelEvent: vi.fn(), trackAddToCart: vi.fn() }));
vi.mock("next/dynamic", async () => {
  const { createElement: h } = await import("react");
  return { default: () => (p: { product: { name: string } }) => h("div", { "data-testid": "product-modal" }, p.product.name) };
});
vi.mock("@/lib/smooth-scroll", () => ({ scrollToElement: vi.fn(), centerInContainer: vi.fn() }));

import { CartProvider } from "./cart-provider";
import { readReceiveMode } from "./receive-mode";
import { SignatureShowcaseHero } from "./signature-showcase-hero";

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

const day = { enabled: true, open: "08:00", close: "19:00" };
const hours: OpeningHours = { "0": day, "1": day, "2": day, "3": day, "4": day, "5": day, "6": day };

function tenant(over: Partial<PublicTenant> = {}): PublicTenant {
  return {
    brand: buildStoreBrand({ name: "Armazém Dona Luiza", slug: "dona-luiza", address: "Rua das Flores, 10 - Centro, Maringá - PR", flagship: false }),
    id: "t1",
    name: "Armazém Dona Luiza",
    slug: "dona-luiza",
    phoneWhatsapp: null,
    logoUrl: null,
    primaryColor: "#8FA876",
    minOrderCents: 1000,
    openingHours: hours,
    estimatedDeliveryMinutes: 40,
    deliveryArea: {} as PublicTenant["deliveryArea"],
    heroBadgeText: "Cafeteria • Empório • Produtos Naturais",
    heroTitle: "Sabor artesanal em cada pausa",
    heroSubtitle: "Cafés especiais e lanches naturais.",
    ...over,
  };
}

const product = (id: string, name: string, over: Partial<CatalogProduct> = {}): CatalogProduct => ({
  id,
  categoryId: "c1",
  name,
  description: null,
  priceCents: 1250,
  imageUrl: null,
  isAvailable: true,
  isFeatured: true,
  sortOrder: 0,
  addonGroups: [],
  ...over,
});

const categories = [
  {
    id: "c1",
    name: "Cafés",
    products: [product("p1", "Espresso"), product("p2", "Cappuccino", { imageUrl: "https://cdn.x/cap.webp" }), product("p3", "Kombucha")],
  },
] as unknown as CatalogCategory[];

const OPEN = { isOpen: true, reason: "OPEN" } as const;

function renderHero(over: { tenant?: Partial<PublicTenant>; store?: typeof OPEN | { isOpen: false; reason: "OUTSIDE_HOURS" }; cats?: CatalogCategory[] } = {}) {
  const wrap = (children: ReactNode) => createElement(CartProvider, { tenantId: "t1", children });
  return render(
    wrap(
      createElement(SignatureShowcaseHero, {
        tenant: tenant(over.tenant),
        store: over.store ?? OPEN,
        categories: over.cats ?? categories,
      }),
    ),
  );
}

describe("SignatureShowcaseHero: copy e topbar", () => {
  it("mostra selo, título, subtítulo, horário, pedido mínimo e status aberto", () => {
    renderHero();
    expect(screen.getByTestId("hero-badge").textContent).toBe("Cafeteria • Empório • Produtos Naturais");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Sabor artesanal em cada pausa");
    expect(screen.getByText("Cafés especiais e lanches naturais.")).toBeTruthy();
    expect(screen.getByTestId("hero-hours").textContent).toBe("Hoje até 19h");
    expect(screen.getByTestId("hero-min-order").textContent).toBe("R$ 10,00");
    expect(screen.getByTestId("hero-status").getAttribute("data-open")).toBe("true");
    expect(screen.getByRole("link", { name: "Entrar" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Abrir sacola/ })).toBeTruthy();
  });

  it("loja fechada e sem textos cadastrados: status fechado e copy padrão com o nome", () => {
    renderHero({ tenant: { heroBadgeText: null, heroTitle: null, heroSubtitle: null }, store: { isOpen: false, reason: "OUTSIDE_HOURS" } });
    expect(screen.getByTestId("hero-status").getAttribute("data-open")).toBe("false");
    expect(screen.queryByTestId("hero-badge")).toBeNull();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Peça online no Armazém Dona Luiza");
  });
});

describe("SignatureShowcaseHero: leque", () => {
  it("renderiza 3 cards (central em destaque, laterais rotacionadas)", () => {
    renderHero();
    const left = screen.queryByTestId("fan-left");
    expect(left).toBeNull(); // começa no primeiro destaque: sem card à esquerda
    const center = screen.getByTestId("fan-center");
    const right = screen.getByTestId("fan-right");
    expect(within(center).getByText("Espresso")).toBeTruthy();
    expect(within(right).getByText("Cappuccino")).toBeTruthy();
    expect(right.style.transform).toContain("rotate(6deg)");
  });

  it("navega pelas setas e clicando no card lateral", () => {
    renderHero();
    fireEvent.click(screen.getByRole("button", { name: "Próximo destaque" }));
    expect(within(screen.getByTestId("fan-center")).getByText("Cappuccino")).toBeTruthy();
    expect(screen.getByTestId("fan-left").style.transform).toContain("rotate(-6deg)");
    expect(screen.getByTestId("fan-right").getAttribute("data-index")).toBe("2");

    fireEvent.click(screen.getByTestId("fan-right"));
    expect(within(screen.getByTestId("fan-center")).getByText("Kombucha")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Próximo destaque" }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Destaque anterior" }));
    expect(within(screen.getByTestId("fan-center")).getByText("Cappuccino")).toBeTruthy();
  });

  it("sem imageUrl mostra a ilustração elegante; com imageUrl mostra a foto", () => {
    renderHero();
    // Espresso (sem foto) no centro: fallback de café, nunca um quadro vazio.
    const fallback = within(screen.getByTestId("fan-center")).getByTestId("showcase-fallback");
    expect(fallback.getAttribute("data-art")).toBe("coffee");
    expect(fallback.getAttribute("style")).toContain("linear-gradient");
    expect(fallback.querySelector("svg")).not.toBeNull();
    // Cappuccino (com foto) à direita: <img>, sem fallback.
    const right = screen.getByTestId("fan-right");
    expect(right.querySelector('img[src="https://cdn.x/cap.webp"]')).not.toBeNull();
    expect(within(right).queryByTestId("showcase-fallback")).toBeNull();
  });

  it("cada card tem selo, categoria, preço e + Adicionar", () => {
    renderHero();
    const center = screen.getByTestId("fan-center");
    expect(within(center).getByText("Produção Artesanal")).toBeTruthy();
    expect(within(center).getByText("Cafés")).toBeTruthy();
    expect(within(center).getByText(/R\$\s?12,50/)).toBeTruthy();
    expect(within(center).getByRole("button", { name: /Adicionar/ })).toBeTruthy();
  });

  it("+ Adicionar coloca o item na sacola e o contador aparece", () => {
    renderHero();
    fireEvent.click(within(screen.getByTestId("fan-center")).getByRole("button", { name: /Adicionar/ }));
    expect(screen.getByRole("button", { name: /Abrir sacola com 1 item/ })).toBeTruthy();
  });

  it("sem produtos no cardápio, o leque não aparece", () => {
    renderHero({ cats: [] });
    expect(screen.queryByTestId("fan")).toBeNull();
  });
});

describe("SignatureShowcaseHero: pedido rápido", () => {
  it("mostra selo, nome, categoria, preço e quantidade; +/- recalcula o botão", () => {
    renderHero();
    const box = screen.getByTestId("quick-order");
    expect(within(box).getByText("Sugestão da casa")).toBeTruthy();
    expect(within(box).getByText("Espresso")).toBeTruthy();
    expect(within(box).getByText("Cafés")).toBeTruthy();
    expect(screen.getByTestId("quick-order-price").textContent).toMatch(/R\$\s?12,50/);
    expect(within(box).getByRole("button", { name: /Adicionar • R\$\s?12,50/ })).toBeTruthy();

    fireEvent.click(within(box).getByRole("button", { name: "Aumentar quantidade" }));
    fireEvent.click(within(box).getByRole("button", { name: "Aumentar quantidade" }));
    expect(screen.getByTestId("quick-order-qty").textContent).toBe("3");
    expect(within(box).getByRole("button", { name: /Adicionar • R\$\s?37,50/ })).toBeTruthy();

    fireEvent.click(within(box).getByRole("button", { name: "Diminuir quantidade" }));
    expect(within(box).getByRole("button", { name: /Adicionar • R\$\s?25,00/ })).toBeTruthy();
  });

  it("acompanha o card central do leque", () => {
    renderHero();
    fireEvent.click(screen.getByRole("button", { name: "Próximo destaque" }));
    expect(within(screen.getByTestId("quick-order")).getByText("Cappuccino")).toBeTruthy();
  });

  it("Adicionar coloca a quantidade na sacola e mostra Adicionado ✓", () => {
    renderHero();
    const box = screen.getByTestId("quick-order");
    fireEvent.click(within(box).getByRole("button", { name: "Aumentar quantidade" }));
    fireEvent.click(within(box).getByRole("button", { name: /Adicionar • / }));
    expect(within(box).getByRole("button", { name: "Adicionado ✓" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Abrir sacola com 2 item/ })).toBeTruthy();
  });

  it("item com complemento obrigatório abre o modal em vez de adicionar", () => {
    const required = {
      id: "g1",
      name: "Tamanho",
      minSelections: 1,
      maxSelections: 1,
      addons: [{ id: "a1", name: "Grande", priceCents: 0 }],
    };
    const cats = [
      { id: "c1", name: "Cafés", products: [product("p1", "Espresso", { addonGroups: [required] as unknown as CatalogProduct["addonGroups"] })] },
    ] as unknown as CatalogCategory[];
    renderHero({ cats });
    fireEvent.click(within(screen.getByTestId("quick-order")).getByRole("button", { name: /Adicionar • / }));
    expect(screen.getByTestId("product-modal").textContent).toBe("Espresso");
    expect(screen.getByRole("button", { name: /Abrir sacola$/ })).toBeTruthy();
  });

  it("sem produtos: só Entrega/Retirada e Explorar Cardápio", () => {
    renderHero({ cats: [] });
    expect(screen.queryByTestId("quick-order")).toBeNull();
    expect(screen.getByRole("radio", { name: "Entrega" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Retirada" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Explorar Cardápio" })).toBeTruthy();
  });

  it("não há campo de busca nem tags de categoria no hero", () => {
    const { container } = renderHero();
    expect(container.querySelector('input[type="search"], input[type="text"]')).toBeNull();
    expect(screen.queryByPlaceholderText(/Buscar/i)).toBeNull();
    expect(screen.getByTestId("fan")).toBeTruthy();
  });
});

describe("SignatureShowcaseHero: Entrega / Retirada", () => {
  it("alterna e guarda a escolha para o checkout", () => {
    renderHero();
    const delivery = screen.getByRole("radio", { name: "Entrega" });
    const pickup = screen.getByRole("radio", { name: "Retirada" });
    expect(delivery.getAttribute("aria-checked")).toBe("true");
    expect(pickup.getAttribute("aria-checked")).toBe("false");

    fireEvent.click(pickup);
    expect(pickup.getAttribute("aria-checked")).toBe("true");
    expect(delivery.getAttribute("aria-checked")).toBe("false");
    expect(readReceiveMode("t1")).toBe("PICKUP");

    fireEvent.click(delivery);
    expect(readReceiveMode("t1")).toBe("DELIVERY");
  });

  it("começa na escolha guardada da última visita", () => {
    window.localStorage.setItem("pb:receive-mode", JSON.stringify({ tenantId: "t1", mode: "PICKUP" }));
    renderHero();
    expect(screen.getByRole("radio", { name: "Retirada" }).getAttribute("aria-checked")).toBe("true");
  });

  it("a escolha de outra loja não vale", () => {
    window.localStorage.setItem("pb:receive-mode", JSON.stringify({ tenantId: "outra", mode: "PICKUP" }));
    renderHero();
    expect(screen.getByRole("radio", { name: "Entrega" }).getAttribute("aria-checked")).toBe("true");
  });
});
