import { describe, expect, it } from "vitest";

import type { DeliveryType, OrderStatus } from "../schemas/common";

import { canClaim, canComplete, canReleaseOrFail, parseOrderCode, scanOutcome } from "./status";

const base = { status: "OUT_FOR_DELIVERY", deliveryType: "DELIVERY" } as const;

describe("regras de status do entregador", () => {
  it("só pega entrega sem dono, em rota e do tipo entrega", () => {
    expect(canClaim({ ...base, courierId: null })).toBe(true);
    expect(canClaim({ ...base, courierId: "x" })).toBe(false);
    expect(canClaim({ status: "PREPARING", deliveryType: "DELIVERY", courierId: null })).toBe(false);
    expect(canClaim({ status: "OUT_FOR_DELIVERY", deliveryType: "PICKUP", courierId: null })).toBe(false);
  });

  it("só conclui a própria entrega em rota", () => {
    expect(canComplete({ ...base, courierId: "a" }, "a")).toBe(true);
    expect(canComplete({ ...base, courierId: "b" }, "a")).toBe(false);
    expect(canComplete({ status: "DELIVERED", deliveryType: "DELIVERY", courierId: "a" }, "a")).toBe(false);
  });

  it("devolver ou registrar ocorrência segue a mesma regra de posse", () => {
    expect(canReleaseOrFail({ ...base, courierId: "a" }, "a")).toBe(true);
    expect(canReleaseOrFail({ ...base, courierId: null }, "a")).toBe(false);
  });
});

describe("parseOrderCode", () => {
  it("lê número puro, com # e o conteúdo do QR", () => {
    expect(parseOrderCode("123")).toBe(123);
    expect(parseOrderCode(" #123 ")).toBe(123);
    expect(parseOrderCode("PB:123")).toBe(123);
    expect(parseOrderCode("pb:0456")).toBe(456);
  });
  it("rejeita lixo", () => {
    expect(parseOrderCode("")).toBeNull();
    expect(parseOrderCode("abc")).toBeNull();
    expect(parseOrderCode("PB:")).toBeNull();
    expect(parseOrderCode("0")).toBeNull();
  });
});

describe("scanOutcome (bipar comanda)", () => {
  const order = (o: Partial<{ status: OrderStatus; deliveryType: DeliveryType; courierId: string | null; courierName: string | null }> = {}) => ({
    orderNumber: 12,
    status: "OUT_FOR_DELIVERY" as const,
    deliveryType: "DELIVERY" as const,
    courierId: null,
    courierName: null,
    ...o,
  });

  it("pedido inexistente", () => {
    expect(scanOutcome(null, "me", 12)).toMatchObject({ kind: "error", message: expect.stringContaining("não encontrado") });
  });
  it("retirada não é entrega", () => {
    expect(scanOutcome(order({ deliveryType: "PICKUP" }), "me", 12)).toMatchObject({ kind: "error", message: expect.stringContaining("retirada") });
  });
  it("ainda em preparo diz o status, sem falar de outro entregador", () => {
    const r = scanOutcome(order({ status: "PREPARING" }), "me", 12);
    expect(r.kind).toBe("error");
    expect(r.message).toContain("Em preparo");
    expect(r.message).not.toContain("outro entregador");
  });
  it("entregue ou cancelado", () => {
    expect(scanOutcome(order({ status: "DELIVERED" }), "me", 12).message).toContain("Entregue");
    expect(scanOutcome(order({ status: "CANCELED" }), "me", 12).message).toContain("Cancelado");
  });
  it("já é dele (atribuída pelo painel ou bipada antes): confirma, sem erro", () => {
    expect(scanOutcome(order({ courierId: "me" }), "me", 12)).toEqual({ kind: "already_mine" });
  });
  it("de outro entregador: cita o nome", () => {
    const r = scanOutcome(order({ courierId: "x", courierName: "Carlos" }), "me", 12);
    expect(r).toMatchObject({ kind: "error" });
    expect(r.message).toContain("Carlos");
  });
  it("livre: pode assumir", () => {
    expect(scanOutcome(order(), "me", 12)).toEqual({ kind: "claim" });
  });
});
