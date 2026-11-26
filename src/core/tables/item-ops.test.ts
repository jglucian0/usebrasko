import { describe, expect, it } from "vitest";

import { orderTotalsFromItems, planTransfer, validateCancelReason } from "./item-ops";

describe("motivo de cancelamento de item", () => {
  it("exige ao menos 5 caracteres de verdade", () => {
    expect(validateCancelReason("")).toMatchObject({ ok: false });
    expect(validateCancelReason("   ab  ")).toMatchObject({ ok: false });
    expect(validateCancelReason(undefined)).toMatchObject({ ok: false });
    expect(validateCancelReason("erro")).toMatchObject({ ok: false });
    expect(validateCancelReason("a  b ")).toMatchObject({ ok: false }); // 3 caracteres depois de limpar
  });
  it("aceita e normaliza espaços", () => {
    expect(validateCancelReason("  cliente   desistiu  ")).toEqual({ ok: true, reason: "cliente desistiu" });
    expect(validateCancelReason("12345")).toEqual({ ok: true, reason: "12345" });
  });
  it("recusa motivo gigante", () => {
    expect(validateCancelReason("x".repeat(201))).toMatchObject({ ok: false });
  });
});

describe("totais do pedido sem os itens retirados", () => {
  it("soma o que sobrou", () => {
    expect(orderTotalsFromItems([{ totalItemCents: 3000 }, { totalItemCents: 1500 }])).toEqual({ subtotalCents: 4500, totalCents: 4500 });
    expect(orderTotalsFromItems([])).toEqual({ subtotalCents: 0, totalCents: 0 });
  });
});

describe("planejamento da transferência", () => {
  it("agrupa por pedido de origem e marca o pedido que fica vazio", () => {
    const itemsByOrder = new Map([
      ["A", [{ id: "a1" }, { id: "a2" }]],
      ["B", [{ id: "b1" }]],
    ]);
    const plan = planTransfer(
      [
        { id: "a1", orderId: "A", totalItemCents: 3000 },
        { id: "b1", orderId: "B", totalItemCents: 1200 },
      ],
      itemsByOrder,
    );
    expect(plan.groups).toEqual([
      { orderId: "A", itemIds: ["a1"], movedCents: 3000, emptiesSource: false },
      { orderId: "B", itemIds: ["b1"], movedCents: 1200, emptiesSource: true },
    ]);
  });
});
