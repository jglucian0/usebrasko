import { describe, expect, it } from "vitest";

import { effectiveMinOrderCents, MIN_DELIVERY_ORDER_CENTS, minOrderMessage } from "./min-order";

describe("min-order", () => {
  it("o painel só pode elevar o mínimo de R$ 33,00", () => {
    expect(MIN_DELIVERY_ORDER_CENTS).toBe(3300);
    expect(effectiveMinOrderCents(0)).toBe(3300);
    expect(effectiveMinOrderCents(2000)).toBe(3300);
    expect(effectiveMinOrderCents(4500)).toBe(4500);
  });

  it("mensagem com valores em reais", () => {
    expect(minOrderMessage(3300, 500).replace(/\s/g, " ")).toBe("Pedido mínimo de R$ 33,00 para entrega (faltam R$ 5,00)");
  });
});
