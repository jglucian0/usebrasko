import { describe, expect, it } from "vitest";

import { attributionFromSearch } from "./attribution";
import { buildCampaignLink, sanitizeCouponCode, slugify } from "./campaign-link";

describe("slugify", () => {
  it("tira acento, espaço e símbolo", () => {
    expect(slugify("Burger do Mês!")).toBe("burger-do-mes");
    expect(slugify("  --Promo  Dia dos Pais-- ")).toBe("promo-dia-dos-pais");
  });
});

describe("sanitizeCouponCode", () => {
  it("aceita código válido em maiúsculas e recusa o resto", () => {
    expect(sanitizeCouponCode(" bemvindo10 ")).toBe("BEMVINDO10");
    expect(sanitizeCouponCode("a")).toBeNull();
    expect(sanitizeCouponCode("<script>")).toBeNull();
    expect(sanitizeCouponCode(undefined)).toBeNull();
  });
});

describe("buildCampaignLink", () => {
  it("monta UTM + cupom e a origem é lida de volta pela captura", () => {
    const link = buildCampaignLink({
      baseUrl: "https://passaporteburguer.com.br/",
      source: "Instagram",
      medium: "social",
      campaign: "Burger do Mês",
      coupon: "bemvindo10",
    });
    const url = new URL(link);
    expect(url.searchParams.get("cupom")).toBe("BEMVINDO10");
    expect(attributionFromSearch(url.search)).toMatchObject({ source: "instagram", medium: "social", campaign: "burger-do-mes" });
  });

  it("ignora campos vazios e cupom inválido", () => {
    const link = buildCampaignLink({ baseUrl: "https://x.com", source: "qrcode", medium: "offline", coupon: "!!" });
    expect(link).toBe("https://x.com/?utm_source=qrcode&utm_medium=offline");
  });
});
