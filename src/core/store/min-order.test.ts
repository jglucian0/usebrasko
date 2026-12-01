import { describe, expect, it } from "vitest";

import { effectiveMinOrderCents, minOrderMessage } from "./min-order";

describe("min-order", () => {
  it("vale o mínimo cadastrado pela loja, sem piso global", () => {
    expect(effectiveMinOrderCents(1000)).toBe(1000);
    expect(effectiveMinOrderCents(3300)).toBe(3300);
    expect(effectiveMinOrderCents(4500)).toBe(4500);
  });

  it("sem mínimo (0, negativo ou inválido) = sem mínimo", () => {
    expect(effectiveMinOrderCents(0)).toBe(0);
    expect(effectiveMinOrderCents(-5)).toBe(0);
    expect(effectiveMinOrderCents(Number.NaN)).toBe(0);
  });

  it("mensagem com valores em reais", () => {
    expect(minOrderMessage(3300, 500).replace(/\s/g, " ")).toBe("Pedido mínimo de R$ 33,00 para entrega (faltam R$ 5,00)");
  });
});
