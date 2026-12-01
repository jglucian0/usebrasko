// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CatalogCategory } from "@/core/schemas/product";

vi.mock("@/lib/track", () => ({ funnelEvent: vi.fn(), trackAddToCart: vi.fn() }));
vi.mock("@/components/analytics/funnel-visit", () => ({ FunnelVisit: () => null }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));

import { CartProvider } from "./cart-provider";
import { Menu } from "./menu";
import { OverlayProvider } from "./overlay-context";

afterEach(cleanup);

const product = (id: string, name: string, description: string) =>
  ({ id, name, description, priceCents: 1000, imageUrl: null, isAvailable: true, addonGroups: [] }) as unknown as CatalogCategory["products"][number];

const categories = [
  { id: "c1", name: "Cafés", products: [product("p1", "Espresso", "Grão especial"), product("p2", "Cappuccino", "Com canela")] },
  { id: "c2", name: "Lanches", products: [product("p3", "Pão de queijo", "Mineiro")] },
] as unknown as CatalogCategory[];

const wrap = (children: ReactNode) => createElement(CartProvider, { tenantId: "t1", children: createElement(OverlayProvider, { children }) });

describe("Menu da vitrine: barra de busca e categorias", () => {
  it("a busca fica sempre visível e filtra por nome ou descrição; o X limpa", () => {
    render(wrap(createElement(Menu, { categories, storeOpen: true, belowFold: true, compactHero: true })));
    expect(screen.getByText("Espresso")).toBeTruthy();
    expect(screen.getByText("Pão de queijo")).toBeTruthy();

    const input = screen.getByPlaceholderText("Buscar produto no cardápio...");
    fireEvent.change(input, { target: { value: "canela" } });
    expect(screen.getByText("Cappuccino")).toBeTruthy();
    expect(screen.queryByText("Espresso")).toBeNull();
    expect(screen.queryByText("Pão de queijo")).toBeNull();

    fireEvent.change(input, { target: { value: "zzz" } });
    expect(screen.getByText(/Nenhum item encontrado/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Limpar busca" }));
    expect(screen.getByText("Espresso")).toBeTruthy();
    expect(screen.getByText("Pão de queijo")).toBeTruthy();
  });

  it("lista as categorias como botões de navegação", () => {
    render(wrap(createElement(Menu, { categories, storeOpen: true, belowFold: true, compactHero: true })));
    expect(screen.getAllByRole("button", { name: "Cafés" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: "Lanches" }).length).toBeGreaterThan(0);
  });
});
