import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/actions/miles", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));

import { milesExpiryMessage } from "@/infra/miles/reminders";

import { MilesView, type MilesViewData } from "./miles-view";

vi.mock("@/infra/db", () => ({ db: {} }));

const data: MilesViewData = {
  enabled: true,
  firstName: "Joao",
  available: 0,
  expiringSoon: 0,
  nextExpiry: null,
  milesPerReal: 10,
  tier: { name: "TURISTA", multiplierPct: 100, orders: 0, windowDays: 90, next: { name: "EXECUTIVA", ordersNeeded: 4, multiplierPct: 120 } },
  cashback: { milesPerReal: 200, minMiles: 500, capPercent: 30, minOrderCents: 3500 },
  welcomeBonusMiles: 150,
  rewards: [{ id: "r1", name: "Sobremesa grátis", milesCost: 100, discountCents: 0, minOrderCents: 1000, freeProductName: "Bolo do Dia" }],
  history: [],
  coupons: [],
  missions: [{ id: "m1", name: "Peça 3x no mês", period: "MONTH", bonusMiles: 2, minOrderCents: 0, done: 0, target: 3, awarded: false }],
};

const render = (over: Partial<MilesViewData>) => renderToStaticMarkup(createElement(MilesView, { data: { ...data, ...over } }));
const store = { flagship: false, name: "Pontos & Cashback", unitLabel: "pontos", icon: "coins" as const };

describe("página de fidelidade do cliente", () => {
  it("loja com pontos não cita milhas, Passaporte, avião nem níveis de viagem", () => {
    for (const html of [render({ program: store }), render({ program: store, enabled: false }), render({ program: store, available: 900 })]) {
      expect(html).not.toMatch(/milha|passaporte|turista|executiva|lucide-plane/i);
    }
    const html = render({ program: store });
    expect(html).toContain("Pontos &amp; Cashback");
    expect(html).toContain("pontos disponíveis");
    expect(html).toContain("Básico");
    expect(html).toContain("Prata");
    expect(html).toContain("Trocar pontos por prêmios");
    expect(html).toContain("em produtos");
  });
  it("a Passaporte continua como era", () => {
    const html = render({ program: { flagship: true, name: "Milhas", unitLabel: "milhas", icon: "plane" } });
    expect(html).toContain("Milhas Passaporte");
    expect(html).toContain("milhas disponíveis");
    expect(html).toContain("Turista");
    expect(html).toContain("em lanches e bebidas");
    expect(html).toContain("lucide-plane");
  });
  it("aviso de saldo vencendo na unidade da loja", () => {
    const text = milesExpiryMessage("Ana", 500, new Date(), null, "pontos");
    expect(text).toContain("Seus 500 pontos");
    expect(text).toContain("renová-los");
    expect(text).not.toMatch(/milha|✈️/i);
    expect(milesExpiryMessage("Ana", 500, new Date())).toContain("Suas 500 milhas");
  });
});
