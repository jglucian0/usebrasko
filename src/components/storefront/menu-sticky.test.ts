// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CatalogCategory } from "@/core/schemas/product";

vi.mock("@/lib/track", () => ({ funnelEvent: vi.fn(), trackAddToCart: vi.fn() }));
vi.mock("@/components/analytics/funnel-visit", () => ({ FunnelVisit: () => null }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));

import { CartProvider } from "./cart-provider";
import { Menu } from "./menu";
import { OverlayProvider } from "./overlay-context";

afterEach(cleanup);

const categories = [{ id: "c1", name: "Cafés", products: [{ id: "p1", name: "Espresso", description: "", priceCents: 500, imageUrl: null, isAvailable: true, addonGroups: [] }] }] as unknown as CatalogCategory[];

function stickyBars(props: Record<string, unknown>) {
  const { container } = render(createElement(CartProvider, { tenantId: "t1", children: createElement(OverlayProvider, { children: createElement(Menu, { categories, storeOpen: true, belowFold: true, ...props }) }) }));
  return Array.from(container.querySelectorAll<HTMLElement>(".sticky"));
}

describe("barra fixa do cardápio (busca e categorias)", () => {
  it("com stickyTop (app do garçom) ancora abaixo do cabeçalho", () => {
    const bars = stickyBars({ stickyTop: "112px" });
    expect(bars.length).toBeGreaterThan(0);
    for (const bar of bars) expect(bar.style.top).toBe("112px");
  });

  it("sem stickyTop (vitrine pública) nada muda: segue top-0 pela classe", () => {
    const bars = stickyBars({});
    for (const bar of bars) expect(bar.style.top).toBe("");
  });
});
