import { describe, expect, it } from "vitest";

import { canLoginOnHost, classifyHost, isValidTenantSlug, normalizeHost, parseHostConfig, RESERVED_SUBDOMAINS } from "./host";

const cfg = { baseDomain: "brasko.com.br", panelHost: "app.brasko.com.br" };

describe("normalizeHost", () => {
  it("minúsculas, sem porta, sem ponto final e sem www", () => {
    expect(normalizeHost("WWW.Loja.com.br:443")).toBe("loja.com.br");
    expect(normalizeHost("loja.com.br.")).toBe("loja.com.br");
    expect(normalizeHost("  ")).toBe("");
    expect(normalizeHost(null)).toBe("");
  });
});

describe("classifyHost", () => {
  it("endereço do painel da plataforma", () => {
    expect(classifyHost("app.brasko.com.br", cfg)).toEqual({ kind: "PANEL" });
    expect(classifyHost("APP.brasko.com.br:3000", cfg)).toEqual({ kind: "PANEL" });
  });

  it("subdomínio de uma loja vira o slug", () => {
    expect(classifyHost("loja1.brasko.com.br", cfg)).toEqual({ kind: "SUBDOMAIN", slug: "loja1" });
    expect(classifyHost("pizza-do-ze.brasko.com.br", cfg)).toEqual({ kind: "SUBDOMAIN", slug: "pizza-do-ze" });
  });

  it("subdomínio reservado ou aninhado não é loja", () => {
    expect(classifyHost("api.brasko.com.br", cfg)).toEqual({ kind: "UNKNOWN" });
    expect(classifyHost("painel.brasko.com.br", cfg)).toEqual({ kind: "UNKNOWN" });
    expect(classifyHost("a.b.brasko.com.br", cfg)).toEqual({ kind: "UNKNOWN" });
  });

  it("o domínio raiz da plataforma (com ou sem www) é o site da Brasko", () => {
    expect(classifyHost("brasko.com.br", cfg)).toEqual({ kind: "PLATFORM_ROOT" });
    expect(classifyHost("www.brasko.com.br", cfg)).toEqual({ kind: "PLATFORM_ROOT" });
  });

  it("painel.<domínio da loja> é o painel dessa loja, identificada pelo domínio sem o prefixo", () => {
    expect(classifyHost("painel.passaporteburguer.com.br", cfg)).toEqual({ kind: "PANEL_OF_DOMAIN", host: "passaporteburguer.com.br" });
    expect(classifyHost("PAINEL.Loja.com.br:443", cfg)).toEqual({ kind: "PANEL_OF_DOMAIN", host: "loja.com.br" });
    expect(classifyHost("painel.com", cfg)).toEqual({ kind: "DOMAIN", host: "painel.com" });
  });

  it("qualquer outro endereço é um domínio próprio a procurar na tabela", () => {
    expect(classifyHost("pedidos.minhaloja.com.br", cfg)).toEqual({ kind: "DOMAIN", host: "pedidos.minhaloja.com.br" });
    expect(classifyHost("www.passaporteburguer.com.br", cfg)).toEqual({ kind: "DOMAIN", host: "passaporteburguer.com.br" });
  });

  it("não confunde um domínio parecido com o base", () => {
    expect(classifyHost("loja.xbrasko.com.br", cfg)).toEqual({ kind: "DOMAIN", host: "loja.xbrasko.com.br" });
    expect(classifyHost("brasko.com.br.evil.com", cfg)).toEqual({ kind: "DOMAIN", host: "brasko.com.br.evil.com" });
  });

  it("sem domínio base configurado tudo é domínio próprio (comportamento antigo)", () => {
    const none = { baseDomain: null, panelHost: null };
    expect(classifyHost("loja1.brasko.com.br", none)).toEqual({ kind: "DOMAIN", host: "loja1.brasko.com.br" });
  });

  it("host vazio", () => {
    expect(classifyHost("", cfg)).toEqual({ kind: "NONE" });
    expect(classifyHost(null, cfg)).toEqual({ kind: "NONE" });
  });

  it("*.localhost no desenvolvimento", () => {
    const dev = { baseDomain: "localhost", panelHost: "app.localhost" };
    expect(classifyHost("app.localhost:3000", dev)).toEqual({ kind: "PANEL" });
    expect(classifyHost("loja1.localhost:3000", dev)).toEqual({ kind: "SUBDOMAIN", slug: "loja1" });
    expect(classifyHost("localhost:3000", dev)).toEqual({ kind: "DOMAIN", host: "localhost" }); // desenvolvimento: loja padrão, sem redirecionar
  });
});

describe("isValidTenantSlug", () => {
  it("aceita letras minúsculas, números e hífen no meio (3 a 30)", () => {
    expect(isValidTenantSlug("loja1")).toBe(true);
    expect(isValidTenantSlug("pizza-do-ze")).toBe(true);
  });

  it("recusa curto, longo, maiúscula, acento, hífen nas pontas e reservados", () => {
    for (const bad of ["ab", "a".repeat(31), "Loja1", "açaí", "-loja", "loja-", "lo ja", "loja.1", ...RESERVED_SUBDOMAINS]) {
      expect(isValidTenantSlug(bad)).toBe(false);
    }
  });
});

describe("parseHostConfig", () => {
  it("lê as variáveis de ambiente, normalizando", () => {
    expect(parseHostConfig({ PLATFORM_BASE_DOMAIN: " Brasko.com.br ", PLATFORM_PANEL_HOST: "APP.brasko.com.br" })).toEqual(cfg);
  });

  it("variável vazia = não configurado", () => {
    expect(parseHostConfig({})).toEqual({ baseDomain: null, panelHost: null });
    expect(parseHostConfig({ PLATFORM_BASE_DOMAIN: "  " })).toEqual({ baseDomain: null, panelHost: null });
  });
});

describe("canLoginOnHost", () => {
  it("o painel único aceita usuário de qualquer loja", () => {
    expect(canLoginOnHost("PANEL", null, "loja-a")).toBe(true);
    expect(canLoginOnHost("PANEL", null, "loja-b")).toBe(true);
  });

  it("o endereço de uma loja só aceita gente da própria loja", () => {
    expect(canLoginOnHost("SUBDOMAIN", "loja-a", "loja-a")).toBe(true);
    expect(canLoginOnHost("SUBDOMAIN", "loja-a", "loja-b")).toBe(false);
    expect(canLoginOnHost("DOMAIN", "loja-a", "loja-b")).toBe(false);
  });

  it("endereço sem loja não aceita login", () => {
    expect(canLoginOnHost("UNKNOWN", null, "loja-a")).toBe(false);
    expect(canLoginOnHost("DOMAIN", null, "loja-a")).toBe(false);
  });
});
