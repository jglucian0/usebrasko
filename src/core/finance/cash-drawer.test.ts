import { describe, expect, it } from "vitest";

import { reconcileCashDrawer } from "./cash-drawer";

describe("reconcileCashDrawer", () => {
  const base = { openingCents: 10_000, cashSalesCents: 45_000, withdrawalsCents: 5_000 };

  it("esperado = abertura + vendas em dinheiro - sangrias", () => {
    expect(reconcileCashDrawer({ ...base, countedCents: null })).toEqual({ expectedCents: 50_000, differenceCents: null, status: "OPEN" });
  });
  it("fechado e batendo", () => {
    expect(reconcileCashDrawer({ ...base, countedCents: 50_000 })).toMatchObject({ differenceCents: 0, status: "BALANCED" });
  });
  it("falta e sobra", () => {
    expect(reconcileCashDrawer({ ...base, countedCents: 49_000 })).toMatchObject({ differenceCents: -1_000, status: "SHORT" });
    expect(reconcileCashDrawer({ ...base, countedCents: 50_500 })).toMatchObject({ differenceCents: 500, status: "OVER" });
  });
});
