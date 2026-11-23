import { describe, expect, it } from "vitest";

import { attributeCartRecoveries, CART_ATTRIBUTION_WINDOW_MS } from "./recovery";

const at = (h: number) => new Date(Date.UTC(2026, 0, 1, 12) + h * 3_600_000);
const order = (id: string, customerId: string, h: number, totalCents = 5000) => ({ id, customerId, createdAt: at(h), totalCents });

describe("attributeCartRecoveries", () => {
  it("conta o pedido feito depois do lembrete, dentro da janela", () => {
    const result = attributeCartRecoveries([{ customerId: "a", sentAt: at(0) }], [order("o1", "a", 2)]);
    expect(result.map((o) => o.id)).toEqual(["o1"]);
  });

  it("ignora pedido anterior ao lembrete, fora da janela ou de outro cliente", () => {
    const reminders = [{ customerId: "a", sentAt: at(10) }];
    const orders = [order("antes", "a", 9), order("tarde", "a", 10 + CART_ATTRIBUTION_WINDOW_MS / 3_600_000 + 1), order("outro", "b", 11)];
    expect(attributeCartRecoveries(reminders, orders)).toEqual([]);
  });

  it("não conta o mesmo pedido duas vezes com vários lembretes", () => {
    const reminders = [
      { customerId: "a", sentAt: at(0) },
      { customerId: "a", sentAt: at(1) },
    ];
    expect(attributeCartRecoveries(reminders, [order("o1", "a", 2)])).toHaveLength(1);
  });
});
