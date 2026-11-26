import { describe, expect, it } from "vitest";

import { calculateWaiterPerformance, commissionFor } from "./waiter-performance";

const S = (over: Partial<Parameters<typeof calculateWaiterPerformance>[0]["sessions"][number]> = {}) => ({
  waiterId: "a",
  guests: 2,
  openedAt: "2026-11-26T20:00:00Z",
  closedAt: "2026-11-26T21:30:00Z",
  subtotalCents: 10000,
  serviceFeeCents: 1000,
  feeSettled: false,
  ...over,
});

describe("comissão", () => {
  it("arredonda ao centavo e ignora valor/porcentagem inválidos", () => {
    expect(commissionFor(10000, 5)).toBe(500);
    expect(commissionFor(3333, 3)).toBe(100);
    expect(commissionFor(0, 5)).toBe(0);
    expect(commissionFor(1000, 0)).toBe(0);
    expect(commissionFor(-5, 10)).toBe(0);
  });
});

describe("desempenho do garçom", () => {
  const result = calculateWaiterPerformance({
    waiterIds: ["a", "b"],
    commissionPct: 10,
    orders: [
      { waiterId: "a", totalCents: 6000, status: "DELIVERED", settled: true },
      { waiterId: "a", totalCents: 4000, status: "DELIVERED", settled: false },
      { waiterId: "a", totalCents: 9999, status: "CANCELED", settled: false },
      { waiterId: "b", totalCents: 2000, status: "PREPARING", settled: false },
      { waiterId: null, totalCents: 5000, status: "DELIVERED", settled: false },
    ],
    sessions: [S(), S({ subtotalCents: 20000, guests: 4, serviceFeeCents: 2000, feeSettled: true, closedAt: "2026-11-26T21:00:00Z" })],
  });
  const a = result.find((r) => r.waiterId === "a")!;

  it("soma vendas sem cancelados e sem pedido de ninguém", () => {
    expect(a.revenueCents).toBe(10000);
    expect(a.orders).toBe(2);
  });
  it("métricas por mesa: ticket médio, tempo e gasto por pessoa", () => {
    expect(a.tables).toBe(2);
    expect(a.avgTicketCents).toBe(15000);
    expect(a.avgTableMinutes).toBe(75);
    expect(a.perGuestCents).toBe(5000);
  });
  it("comissão total e o pendente só do que não foi acertado", () => {
    expect(a.commissionCents).toBe(1000);
    expect(a.pendingCommissionCents).toBe(400);
    expect(a.serviceFeeCents).toBe(3000);
    expect(a.pendingServiceFeeCents).toBe(1000);
  });
  it("ordena por vendas e garçom sem movimento fica zerado", () => {
    expect(result.map((r) => r.waiterId)).toEqual(["a", "b"]);
    const empty = calculateWaiterPerformance({ waiterIds: ["x"], orders: [], sessions: [], commissionPct: 10 })[0];
    expect(empty).toMatchObject({ revenueCents: 0, tables: 0, avgTicketCents: 0, avgTableMinutes: 0, perGuestCents: 0 });
  });
});
