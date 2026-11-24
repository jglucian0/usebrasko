import { describe, expect, it } from "vitest";

import { groupSettlementBatches, type SettledOrderRow } from "./settlement-history";

const row = (o: Partial<SettledOrderRow>): SettledOrderRow => ({
  courierId: "c1",
  courierName: "Zé",
  settledAt: new Date("2026-05-01T22:00:00Z"),
  orderNumber: 1,
  feeCents: 700,
  totalCents: 4000,
  ...o,
});

describe("groupSettlementBatches", () => {
  it("agrupa por entregador e instante, somando valores", () => {
    const out = groupSettlementBatches([row({ orderNumber: 12 }), row({ orderNumber: 10, feeCents: 800, totalCents: 5000 })]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ orders: 2, feeCents: 1500, totalCents: 9000, orderNumbers: [10, 12] });
  });
  it("separa entregadores e fechamentos diferentes, mais recente primeiro", () => {
    const out = groupSettlementBatches([
      row({ orderNumber: 1 }),
      row({ orderNumber: 2, courierId: "c2", courierName: "Ana" }),
      row({ orderNumber: 3, settledAt: new Date("2026-05-02T22:00:00Z") }),
    ]);
    expect(out.map((b) => [b.courierName, b.settledAt.slice(0, 10)])).toEqual([
      ["Zé", "2026-05-02"],
      ["Ana", "2026-05-01"],
      ["Zé", "2026-05-01"],
    ]);
  });
  it("lista vazia devolve vazio", () => {
    expect(groupSettlementBatches([])).toEqual([]);
  });
});
