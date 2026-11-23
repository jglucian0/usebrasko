import { describe, expect, it } from "vitest";

import { pickBestCoupon, type CartCoupon } from "./calculate-cart";

const lines = [{ productId: "p1", unitPriceCents: 3000 }];
const coupon = (over: Partial<CartCoupon>): { coupon: CartCoupon } => ({
  coupon: { code: "X", type: "PERCENT", value: 10, minOrderCents: 0, ...over },
});

describe("pickBestCoupon", () => {
  it("escolhe o de maior benefício, nunca soma", () => {
    const best = pickBestCoupon(
      [coupon({ code: "DEZ", value: 10 }), coupon({ code: "VINTE", value: 20 }), coupon({ code: "FIXO", type: "FIXED", value: 500 })],
      5000,
      lines,
      0,
    );
    expect(best?.candidate.coupon.code).toBe("VINTE");
    expect(best?.benefitCents).toBe(1000);
  });

  it("frete grátis vale a taxa da entrega e nada na retirada", () => {
    const freeShip = coupon({ code: "FRETE", type: "FIXED", value: 0, freeShipping: true });
    expect(pickBestCoupon([freeShip], 5000, lines, 800)?.benefitCents).toBe(800);
    expect(pickBestCoupon([freeShip], 5000, lines, 0)).toBeNull();
  });

  it("frete grátis pode vencer um desconto menor", () => {
    const best = pickBestCoupon(
      [coupon({ code: "DEZ", value: 10 }), coupon({ code: "FRETE", type: "FIXED", value: 0, freeShipping: true })],
      5000,
      lines,
      900,
    );
    expect(best?.candidate.coupon.code).toBe("FRETE");
  });

  it("ignora cupom que o pedido não alcança (mínimo)", () => {
    expect(pickBestCoupon([coupon({ minOrderCents: 8000 })], 5000, lines, 0)).toBeNull();
  });

  it("brinde só vale se o item está no pedido", () => {
    const gift = coupon({ code: "BRINDE", type: "FIXED", value: 0, freeProductId: "p1" });
    expect(pickBestCoupon([gift], 5000, lines, 0)?.benefitCents).toBe(3000);
    expect(pickBestCoupon([gift], 5000, [{ productId: "p2", unitPriceCents: 2000 }], 0)).toBeNull();
  });
});
