import { describe, expect, it } from "vitest";

import { elapsedMinutes, isOverEta, summarizeColumn, tabLabel } from "./kds-summary";

const orders = [
  { status: "RECEIVED", totalCents: 5000 },
  { status: "RECEIVED", totalCents: 9850 },
  { status: "PREPARING", totalCents: 4000 },
  { status: "OUT_FOR_DELIVERY", totalCents: 3000 },
  { status: "READY_FOR_PICKUP", totalCents: 2000 },
  { status: "DELIVERED", totalCents: 7000 },
  { status: "CANCELED", totalCents: 1000 },
];

describe("summarizeColumn", () => {
  it("conta e soma só os pedidos do status da coluna (Novos)", () => {
    expect(summarizeColumn(orders, ["RECEIVED"])).toEqual({ count: 2, totalCents: 14850 });
  });

  it("Na Chapa", () => {
    expect(summarizeColumn(orders, ["PREPARING"])).toEqual({ count: 1, totalCents: 4000 });
  });

  it("Em Rota / Pronto junta os dois status", () => {
    expect(summarizeColumn(orders, ["OUT_FOR_DELIVERY", "READY_FOR_PICKUP"])).toEqual({ count: 2, totalCents: 5000 });
  });

  it("coluna vazia = zero, e entregues/cancelados nunca somam", () => {
    expect(summarizeColumn([], ["RECEIVED"])).toEqual({ count: 0, totalCents: 0 });
    expect(summarizeColumn(orders, ["AWAITING_PAYMENT"])).toEqual({ count: 0, totalCents: 0 });
  });
});

describe("tabLabel", () => {
  it("formata a aba do celular", () => {
    expect(tabLabel("Novos", 3)).toBe("Novos (3)");
  });
});

describe("tempo decorrido", () => {
  const now = Date.parse("2026-01-01T12:00:00Z");
  it("calcula minutos inteiros e nunca negativos", () => {
    expect(elapsedMinutes("2026-01-01T11:20:30Z", now)).toBe(39);
    expect(elapsedMinutes("2026-01-01T12:05:00Z", now)).toBe(0);
    expect(elapsedMinutes("lixo", now)).toBe(0);
  });
  it("alerta só depois do tempo estimado", () => {
    expect(isOverEta("2026-01-01T11:20:00Z", now, 40)).toBe(false);
    expect(isOverEta("2026-01-01T11:19:00Z", now, 40)).toBe(true);
  });
});
