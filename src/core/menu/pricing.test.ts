import { describe, expect, it } from "vitest";

import type { CatalogProduct } from "../schemas/product";
import { getProductDisplayPrice } from "./pricing";

const addon = (priceCents: number, isAvailable = true) => ({ priceCents, isAvailable });
const product = (priceCents: number, groups: { minSelections: number; addons: ReturnType<typeof addon>[] }[]) =>
  ({ priceCents, addonGroups: groups }) as unknown as CatalogProduct;

describe("getProductDisplayPrice", () => {
  it("sem grupos obrigatórios mostra o preço base", () => {
    expect(getProductDisplayPrice(product(3000, [{ minSelections: 0, addons: [addon(500)] }]))).toEqual({ cents: 3000, from: false });
  });

  it("soma as escolhas obrigatórias mais baratas e marca 'a partir de'", () => {
    expect(getProductDisplayPrice(product(0, [{ minSelections: 1, addons: [addon(2000), addon(3500)] }]))).toEqual({ cents: 2000, from: true });
    expect(getProductDisplayPrice(product(1000, [{ minSelections: 2, addons: [addon(300), addon(100), addon(500)] }]))).toEqual({ cents: 1400, from: true });
  });

  it("ignora adicionais indisponíveis e preços todos iguais não são 'a partir de'", () => {
    expect(getProductDisplayPrice(product(0, [{ minSelections: 1, addons: [addon(100, false), addon(400), addon(400)] }]))).toEqual({ cents: 400, from: false });
  });
});
