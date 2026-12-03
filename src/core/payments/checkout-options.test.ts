import { describe, expect, it } from "vitest";

import { defaultPayChoice, isOnlinePaymentMethod } from "./checkout-options";

describe("opções de pagamento", () => {
  it("só Pix e cartão online são cobrança online", () => {
    expect(["PIX", "CREDIT_CARD", "CARD_ON_DELIVERY", "CASH", null].map(isOnlinePaymentMethod)).toEqual([true, true, false, false, false]);
  });
  it("sem conta de cobrança o Pix não vem marcado", () => {
    expect(defaultPayChoice(true)).toBe("PIX");
    expect(defaultPayChoice(false)).toBe("ONSITE_CREDIT");
  });
});
