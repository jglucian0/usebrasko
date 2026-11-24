import { describe, expect, it } from "vitest";

import type { CatalogDeliveryZone, CatalogProduct } from "../schemas/product";
import { calculateCart, couponDiscountCents, type CartCoupon, type CalculateCartParams } from "./calculate-cart";

const addon = (id: string, priceCents: number, extra: Partial<{ maxQuantity: number; isAvailable: boolean }> = {}) => ({
  id,
  name: `adicional ${id}`,
  priceCents,
  maxQuantity: 2,
  isAvailable: true,
  ...extra,
});

const burger = {
  id: "burger",
  categoryId: "c1",
  name: "Saint Louis",
  description: null,
  priceCents: 3000,
  imageUrl: null,
  isAvailable: true,
  isFeatured: false,
  sortOrder: 0,
  addonGroups: [
    {
      id: "g-ponto",
      name: "Ponto",
      minSelections: 1,
      maxSelections: 1,
      sortOrder: 0,
      addons: [addon("mal", 0), addon("bem", 0)],
    },
    {
      id: "g-extra",
      name: "Extras",
      minSelections: 0,
      maxSelections: 2,
      sortOrder: 1,
      addons: [addon("bacon", 500), addon("off", 300, { isAvailable: false })],
    },
  ],
} as unknown as CatalogProduct;

const drink = { ...burger, id: "drink", name: "Coca", priceCents: 800, addonGroups: [] } as unknown as CatalogProduct;
const hidden = { ...drink, id: "hidden", isAvailable: false } as unknown as CatalogProduct;

const zone = (feeCents: number, isActive = true) =>
  ({ id: "z", neighborhood: "Centro", feeCents, estimatedMinutes: 40, isActive }) as unknown as CatalogDeliveryZone;

const base = (over: Partial<CalculateCartParams>): CalculateCartParams => ({
  items: [],
  catalog: [burger, drink, hidden],
  deliveryType: "PICKUP",
  minOrderCents: 3300,
  ...over,
});

const item = (productId: string, quantity = 1, addons: { addonId: string; quantity: number }[] = []) => ({
  productId,
  quantity,
  addons,
});

const codes = (r: ReturnType<typeof calculateCart>) => (r.ok ? [] : r.errors.map((e) => e.code));

describe("calculateCart: itens e adicionais", () => {
  it("carrinho vazio", () => {
    expect(codes(calculateCart(base({ items: [] })))).toEqual(["EMPTY_CART"]);
  });

  it("produto simples multiplica pela quantidade", () => {
    const r = calculateCart(base({ items: [item("drink", 3)] }));
    expect(r).toMatchObject({ ok: true, subtotalCents: 2400, totalCents: 2400, deliveryFeeCents: 0, discountCents: 0 });
  });

  it("adicionais entram no preço unitário antes de multiplicar pela quantidade", () => {
    const r = calculateCart(base({ items: [item("burger", 2, [{ addonId: "mal", quantity: 1 }, { addonId: "bacon", quantity: 2 }])] }));
    expect(r).toMatchObject({ ok: true, subtotalCents: (3000 + 1000) * 2 });
    if (r.ok) expect(r.lines[0].addons).toHaveLength(2);
  });

  it("consolida seleções repetidas do mesmo adicional", () => {
    const r = calculateCart(base({ items: [item("burger", 1, [{ addonId: "mal", quantity: 1 }, { addonId: "bacon", quantity: 1 }, { addonId: "bacon", quantity: 1 }])] }));
    expect(r).toMatchObject({ ok: true, subtotalCents: 4000 });
  });

  it("produto inexistente ou indisponível", () => {
    expect(codes(calculateCart(base({ items: [item("nada")] })))).toEqual(["PRODUCT_NOT_FOUND"]);
    expect(codes(calculateCart(base({ items: [item("hidden")] })))).toEqual(["PRODUCT_UNAVAILABLE"]);
  });

  it("grupo obrigatório sem escolha", () => {
    expect(codes(calculateCart(base({ items: [item("burger")] })))).toEqual(["ADDON_MIN_SELECTIONS"]);
  });

  it("máximo por grupo, máximo por adicional, indisponível e inválido", () => {
    const ponto = [{ addonId: "mal", quantity: 1 }];
    expect(codes(calculateCart(base({ items: [item("burger", 1, [...ponto, { addonId: "bem", quantity: 1 }])] })))).toEqual(["ADDON_MAX_SELECTIONS"]);
    expect(codes(calculateCart(base({ items: [item("burger", 1, [...ponto, { addonId: "bacon", quantity: 3 }])] })))).toContain("ADDON_MAX_QUANTITY");
    expect(codes(calculateCart(base({ items: [item("burger", 1, [...ponto, { addonId: "off", quantity: 1 }])] })))).toContain("ADDON_UNAVAILABLE");
    expect(codes(calculateCart(base({ items: [item("burger", 1, [...ponto, { addonId: "fantasma", quantity: 1 }])] })))).toContain("ADDON_INVALID");
  });
});

describe("calculateCart: entrega, mínimo e troco", () => {
  const ok = [item("burger", 1, [{ addonId: "mal", quantity: 1 }])]; // R$ 30,00

  it("entrega exige zona ativa e soma a taxa ao total", () => {
    expect(codes(calculateCart(base({ items: ok, deliveryType: "DELIVERY", minOrderCents: 0 })))).toEqual(["ZONE_REQUIRED"]);
    expect(codes(calculateCart(base({ items: ok, deliveryType: "DELIVERY", minOrderCents: 0, deliveryZone: zone(699, false) })))).toEqual(["ZONE_INACTIVE"]);
    expect(calculateCart(base({ items: ok, deliveryType: "DELIVERY", minOrderCents: 0, deliveryZone: zone(699) }))).toMatchObject({ ok: true, deliveryFeeCents: 699, totalCents: 3699 });
  });

  it("mínimo vale só para entrega e sobre o subtotal sem taxa", () => {
    expect(codes(calculateCart(base({ items: ok, deliveryType: "DELIVERY", deliveryZone: zone(100) })))).toEqual(["MIN_ORDER_NOT_REACHED"]);
    expect(calculateCart(base({ items: ok, deliveryType: "PICKUP" })).ok).toBe(true);
  });

  it("troco menor que o total é recusado", () => {
    expect(codes(calculateCart(base({ items: ok, paymentMethod: "CASH", changeForCents: 2000 })))).toEqual(["CHANGE_INSUFFICIENT"]);
    expect(calculateCart(base({ items: ok, paymentMethod: "CASH", changeForCents: 5000 })).ok).toBe(true);
  });
});

describe("calculateCart: cupons", () => {
  const items = [item("burger", 1, [{ addonId: "mal", quantity: 1 }])]; // R$ 30,00
  const coupon = (over: Partial<CartCoupon>): CartCoupon => ({ code: "X", type: "PERCENT", value: 10, minOrderCents: 0, ...over });

  it("percentual e fixo incidem só sobre os itens", () => {
    expect(calculateCart(base({ items, coupon: coupon({ value: 10 }) }))).toMatchObject({ ok: true, discountCents: 300, totalCents: 2700 });
    expect(calculateCart(base({ items, coupon: coupon({ type: "FIXED", value: 500 }) }))).toMatchObject({ discountCents: 500, totalCents: 2500 });
  });

  it("desconto nunca passa do subtotal nem do teto em %", () => {
    expect(couponDiscountCents(3000, { type: "FIXED", value: 9999 })).toBe(3000);
    expect(couponDiscountCents(3000, { type: "PERCENT", value: 100, maxDiscountPercent: 20 })).toBe(600);
  });

  it("cupom de frete grátis zera a taxa", () => {
    const r = calculateCart(base({ items, deliveryType: "DELIVERY", minOrderCents: 0, deliveryZone: zone(699), coupon: coupon({ type: "FIXED", value: 0, freeShipping: true }) }));
    expect(r).toMatchObject({ ok: true, deliveryFeeCents: 0, totalCents: 3000 });
  });

  it("brinde desconta 1 unidade e exige o produto no pedido", () => {
    const withGift = calculateCart(base({ items: [item("drink", 2), ...items], coupon: coupon({ freeProductId: "drink", freeProductName: "Coca" }) }));
    expect(withGift).toMatchObject({ ok: true, discountCents: 800 });
    expect(codes(calculateCart(base({ items, coupon: coupon({ freeProductId: "drink", freeProductName: "Coca" }) })))).toEqual(["COUPON_PRODUCT_MISSING"]);
  });

  it("mínimo do cupom não atingido", () => {
    expect(codes(calculateCart(base({ items, coupon: coupon({ minOrderCents: 9000 }) })))).toEqual(["COUPON_MIN_NOT_REACHED"]);
  });
});
