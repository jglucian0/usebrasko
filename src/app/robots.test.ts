import { beforeEach, describe, expect, it, vi } from "vitest";

const hostTarget = vi.fn();
const requestBrand = vi.fn();

vi.mock("@/infra/tenant/resolve", () => ({ getHostTarget: () => hostTarget() }));
vi.mock("@/infra/brand/get-brand", () => ({
  getRequestBrand: () => requestBrand(),
  getBrandOrDefault: async () => ({ origin: "https://loja1.brasko.com.br" }),
}));

import robots from "./robots";

beforeEach(() => {
  hostTarget.mockResolvedValue({ kind: "SUBDOMAIN", slug: "loja1" });
  requestBrand.mockResolvedValue({ origin: "https://loja1.brasko.com.br" });
});

describe("robots.txt", () => {
  it("libera o site e bloqueia áreas privadas e de API para crawlers", async () => {
    const rule = ((await robots()).rules as { userAgent: string; allow: string; disallow: string[] }[])[0];
    expect(rule.userAgent).toBe("*");
    expect(rule.allow).toBe("/");
    for (const path of ["/api/", "/admin/", "/checkout/", "/milhas/", "/pedidos/", "/meus-pedidos/"]) {
      expect(rule.disallow).toContain(path);
    }
  });

  it("o sitemap e o host apontam para o endereço da própria loja", async () => {
    const result = await robots();
    expect(result.sitemap).toBe("https://loja1.brasko.com.br/sitemap.xml");
    expect(result.host).toBe("https://loja1.brasko.com.br");
  });

  it("o painel único não é indexado", async () => {
    hostTarget.mockResolvedValue({ kind: "PANEL" });
    const rule = ((await robots()).rules as { disallow: string }[])[0];
    expect(rule.disallow).toBe("/");
  });
});
