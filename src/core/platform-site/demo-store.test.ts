import { describe, expect, it } from "vitest";

import { cartSummary, changeQuantity, DEMO_DELIVERY_FEE_CENTS, DEMO_MENU, demoConfirmation, type DemoCart } from "./demo-store";

const cart: DemoCart = { smash: 2, refri: 1 };

describe("loja modelo", () => {
  it("soma itens em centavos e só cobra frete na entrega", () => {
    expect(cartSummary(cart, false)).toMatchObject({ count: 3, itemsCents: 7_680, feeCents: 0, totalCents: 7_680 });
    expect(cartSummary(cart, true).totalCents).toBe(7_680 + DEMO_DELIVERY_FEE_CENTS);
    expect(cartSummary({}, true)).toMatchObject({ count: 0, totalCents: 0 });
  });

  it("quantidade não passa dos limites e item desconhecido não entra", () => {
    expect(changeQuantity({}, "smash", 1)).toEqual({ smash: 1 });
    expect(changeQuantity({ smash: 1 }, "smash", -1)).toEqual({});
    expect(changeQuantity({}, "smash", -1)).toEqual({});
    expect(changeQuantity({ smash: 20 }, "smash", 1)).toEqual({ smash: 20 });
    expect(changeQuantity(cart, "inexistente", 1)).toBe(cart);
  });

  it("a confirmação é a do sistema, com o total do carrinho", () => {
    const text = demoConfirmation(cart, { delivery: true, payment: "CARD_ON_DELIVERY" }).replace(/ /g, " ");
    expect(text).toContain("Pagamento na entrega: cartão na máquina");
    expect(text).toContain("R$ 84,80");
  });

  it("todo item tem preço inteiro e id único", () => {
    expect(new Set(DEMO_MENU.map((i) => i.id)).size).toBe(DEMO_MENU.length);
    for (const item of DEMO_MENU) expect(Number.isInteger(item.priceCents)).toBe(true);
  });
});
