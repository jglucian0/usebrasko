import { describe, expect, it } from "vitest";

import robots from "./robots";

describe("robots.txt", () => {
  const rule = (robots().rules as { userAgent: string; allow: string; disallow: string[] }[])[0];

  it("libera o site e bloqueia áreas privadas e de API para crawlers", () => {
    expect(rule.userAgent).toBe("*");
    expect(rule.allow).toBe("/");
    for (const path of ["/api/", "/admin/", "/checkout/", "/milhas/", "/pedidos/", "/meus-pedidos/"]) {
      expect(rule.disallow).toContain(path);
    }
  });
});
