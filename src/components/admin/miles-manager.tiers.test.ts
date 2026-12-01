// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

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

async function openRules(unit: string) {
  const user = userEvent.setup();
  const view = render(createElement(MilesManager, { data, unit }));
  await user.click(screen.getByText(/Regras & Níveis/));
  return view;
}
afterEach(() => cleanup());

describe("níveis na aba de regras", () => {
  it("programa de milhas mantém Turista, Executiva e Primeira Classe", async () => {
    const { container } = await openRules("milhas");
    expect(container.textContent).toContain("Níveis: Turista, Executiva e Primeira Classe");
    expect(container.textContent).toContain("Executiva: pedidos");
    expect(container.textContent).toContain("Primeira Classe: multiplicador");
    expect(container.textContent).toContain("Quantas milhas valem R$ 1,00");
  });

  it("programa de pontos usa Básico, Prata e Ouro e não cita viagem", async () => {
    const { container } = await openRules("pontos");
    expect(container.textContent).toContain("Níveis: Básico, Prata e Ouro");
    expect(container.textContent).toContain("Prata: pedidos");
    expect(container.textContent).toContain("Ouro: multiplicador");
    expect(container.textContent).toContain("Quantos pontos valem R$ 1,00");
    expect(container.textContent).not.toMatch(/turista|executiva|primeira classe|milha/i);
  });
});
