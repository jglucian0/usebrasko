import { describe, expect, it } from "vitest";

import { storefrontLinks } from "./storefront-links";

describe("menu do site", () => {
  it("mostra a fidelidade de qualquer loja com o nome do programa dela", () => {
    expect(storefrontLinks({ loyaltyEnabled: true, loyaltyName: "Pontos & Cashback" }).map((l) => l.label)).toEqual(["Cardápio", "Pontos & Cashback"]);
  });
  it("some com o módulo desligado", () => {
    expect(storefrontLinks({ loyaltyEnabled: false, loyaltyName: "Pontos" }).map((l) => l.href)).toEqual(["/#cardapio"]);
  });
});
