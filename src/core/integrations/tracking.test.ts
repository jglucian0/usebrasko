import { describe, expect, it } from "vitest";

import { marketingInputSchema } from "./config";
import { isTrackableLocation, trackableUrl } from "./tracking";

describe("onde o pixel pode rodar", () => {
  it.each(["/", "/cardapio", "/checkout", "/links", "/pedido/abc"])("%s é liberado", (path) => {
    expect(isTrackableLocation(path)).toBe(true);
  });

  it.each(["/admin/pedidos", "/super-admin", "/garcom", "/entregador/login", "/cardapio-rapido", "/completar-cadastro", "/carrinho/tok", "/mesa/tok"])("%s nunca", (path) => {
    expect(isTrackableLocation(path)).toBe(false);
  });

  it("endereço com token não é rastreado nem repassado", () => {
    expect(isTrackableLocation("/pedido/1/pagamento", "?token=abc")).toBe(false);
    expect(trackableUrl("https://loja.test/pedido/1?token=abc&utm_source=ig")).toBe("https://loja.test/pedido/1?utm_source=ig");
  });
});

describe("cadastro de anúncios", () => {
  it("vazio vira nulo e id inválido é recusado (entra em script no navegador)", () => {
    expect(marketingInputSchema.parse({ metaPixelId: "", metaCapiToken: "", gaMeasurementId: "g-abc123" })).toEqual({
      metaPixelId: null,
      metaCapiToken: null,
      gaMeasurementId: "G-ABC123",
    });
    expect(marketingInputSchema.safeParse({ metaPixelId: "1');alert(1)//", metaCapiToken: "", gaMeasurementId: "" }).success).toBe(false);
  });
});
