import { describe, expect, it, vi } from "vitest";

vi.mock("@/infra/db", () => ({ db: {} }));

import { claimWithinLimit } from "./coupons";

const o = (id: string, customerId = "c1") => ({ id, customerId });

describe("claimWithinLimit (cupom de uso único sob corrida)", () => {
  it("com maxUses=1 só o primeiro pedido vivo mantém o cupom", () => {
    const live = [o("a"), o("b"), o("c")];
    expect(claimWithinLimit(live, "a", "c1", 1, null)).toBe(true);
    expect(claimWithinLimit(live, "b", "c1", 1, null)).toBe(false);
    expect(claimWithinLimit(live, "c", "c1", 1, null)).toBe(false);
  });

  it("10 pedidos simultâneos com maxUses=1 resultam em exatamente 1 vencedor", () => {
    const live = Array.from({ length: 10 }, (_, i) => o(`o${i}`));
    const winners = live.filter((x) => claimWithinLimit(live, x.id, x.customerId, 1, null));
    expect(winners).toHaveLength(1);
  });

  it("respeita o limite por cliente (firstOrderOnly = 1) sem punir outros clientes", () => {
    const live = [o("a", "c1"), o("b", "c2"), o("c", "c1")];
    expect(claimWithinLimit(live, "b", "c2", null, 1)).toBe(true);
    expect(claimWithinLimit(live, "c", "c1", null, 1)).toBe(false);
  });

  it("sem limites, todos passam; pedido fora da lista (cancelado) não é barrado", () => {
    expect(claimWithinLimit([o("a"), o("b")], "b", "c1", null, null)).toBe(true);
    expect(claimWithinLimit([o("a")], "zzz", "c1", 1, null)).toBe(true);
  });
});
