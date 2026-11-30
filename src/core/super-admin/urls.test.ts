import { describe, expect, it } from "vitest";

import { tenantUrls } from "./urls";

describe("tenantUrls", () => {
  it("sem domínio próprio: cardápio no subdomínio e painel no endereço único", () => {
    const u = tenantUrls({ slug: "divinoburguer", host: null });
    expect(u.storefront.url).toBe("https://divinoburguer.usebrasko.com.br");
    expect(u.panel.url).toBe("https://app.usebrasko.com.br");
    expect(u.custom).toEqual([]);
    expect(u.dns).toEqual([]);
  });

  it("com domínio próprio: mostra cardápio e painel.<domínio> e as instruções de CNAME", () => {
    const u = tenantUrls({ slug: "passaporteburguer", host: "passaporteburguer.com.br" });
    expect(u.custom.map((c) => c.url)).toEqual(["https://passaporteburguer.com.br", "https://painel.passaporteburguer.com.br"]);
    expect(u.dns).toEqual([
      { type: "CNAME", name: "passaporteburguer.com.br", target: "passaporteburguer.usebrasko.com.br" },
      { type: "CNAME", name: "painel.passaporteburguer.com.br", target: "passaporteburguer.usebrasko.com.br" },
    ]);
  });

  it("respeita o domínio base e o painel configurados no ambiente", () => {
    const u = tenantUrls({ slug: "x", host: null, baseDomain: "brasko.dev", panelHost: "painel.brasko.dev" });
    expect(u.storefront.url).toBe("https://x.brasko.dev");
    expect(u.panel.url).toBe("https://painel.brasko.dev");
  });
});
