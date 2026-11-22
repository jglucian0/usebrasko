import { describe, expect, it } from "vitest";

import { applyLiveStatuses, hasLiveChange } from "./live-orders";

const base = [
  { id: "a", status: "PREPARING", cancelReason: null, total: 1 },
  { id: "b", status: "DELIVERED", cancelReason: null, total: 2 },
];

describe("live-orders", () => {
  it("aplica status/cancelReason vindos do polling sem mexer no resto", () => {
    const merged = applyLiveStatuses(base, [{ id: "a", status: "OUT_FOR_DELIVERY", cancelReason: null }]);
    expect(merged[0]).toEqual({ id: "a", status: "OUT_FOR_DELIVERY", cancelReason: null, total: 1 });
    expect(merged[1]).toBe(base[1]);
  });

  it("ignora ids desconhecidos e devolve a mesma lista quando nada muda", () => {
    expect(applyLiveStatuses(base, [{ id: "x", status: "CANCELED", cancelReason: "r" }])).toEqual(base);
    expect(applyLiveStatuses(base, [])).toBe(base);
  });

  it("hasLiveChange indica se algum pedido mudou de status", () => {
    expect(hasLiveChange(base, [{ id: "a", status: "PREPARING", cancelReason: null }])).toBe(false);
    expect(hasLiveChange(base, [{ id: "a", status: "READY", cancelReason: null }])).toBe(true);
  });
});
