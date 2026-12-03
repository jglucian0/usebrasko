import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/actions/admin", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined }), usePathname: () => "/admin/milhas" }));

import type { AdminMiles } from "@/actions/admin";
import { DEFAULT_MILES_CONFIG } from "@/core/miles/ledger";

import { MilesManager } from "./miles-manager";

const data: AdminMiles = {
  missions: [],
  rewards: [],
  products: [],
  config: DEFAULT_MILES_CONFIG,
  stats: { issued30d: 0, redeemed30d: 0, customersWithMiles: 0, couponsRedeemed30d: 0 },
  dashboard: { activeCustomers30d: 0, recurringCustomers30d: 0, recurringRevenueCents30d: 0, spendByDay: [], top: [] },
};

const render = (unit?: string) => renderToStaticMarkup(createElement(MilesManager, { data, ...(unit ? { unit } : {}) }));

describe("tela do programa de fidelidade segue a unidade da loja", () => {
  it("loja de milhas continua com os textos de milhas", () => {
    const html = render("milhas");
    expect(html).toContain("Programa de milhas");
    expect(html).toContain("O cliente ganha milhas a cada pedido pago");
    expect(html).toContain("Milhas emitidas");
    expect(html).toContain("Milhas resgatadas");
    expect(html).toContain("Clientes com milhas");
  });

  it("sem informar a unidade o texto é neutro (pontos)", () => {
    expect(render()).toContain("Programa de pontos");
    expect(render()).not.toMatch(/milha/i);
  });

  it("loja de pontos não mostra a palavra milhas em lugar nenhum", () => {
    const html = render("pontos");
    expect(html).toContain("Programa de pontos");
    expect(html).toContain("O cliente ganha pontos a cada pedido pago");
    expect(html).toContain("Pontos emitidos");
    expect(html).toContain("Pontos resgatados");
    expect(html).toContain("Clientes com pontos");
    expect(html).not.toMatch(/milha/i);
  });

  it("outra unidade (ex.: cashback em R$) também não vaza milhas", () => {
    expect(render("R$")).not.toMatch(/milha/i);
  });
});
