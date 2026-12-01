import { describe, expect, it } from "vitest";

import { storefrontOrigin } from "./public-url";

const base = { defaultSlug: "passaporteburguer", flagshipUrl: "https://passaporteburguer.com.br/", baseDomain: "usebrasko.com.br" };

describe("storefrontOrigin", () => {
  it("a Passaporte mantém o endereço dela", () => {
    expect(storefrontOrigin({ ...base, slug: "passaporteburguer", customHost: null })).toBe("https://passaporteburguer.com.br");
  });
  it("loja comum usa slug.domínio da plataforma", () => {
    expect(storefrontOrigin({ ...base, slug: "armazemdonaluiza", customHost: null })).toBe("https://armazemdonaluiza.usebrasko.com.br");
  });
  it("domínio próprio vence", () => {
    expect(storefrontOrigin({ ...base, slug: "armazemdonaluiza", customHost: " Cardapio.Armazem.com.br " })).toBe("https://cardapio.armazem.com.br");
  });
  it("sem domínio base configurado cai no padrão da plataforma", () => {
    expect(storefrontOrigin({ ...base, baseDomain: null, slug: "loja1", customHost: null })).toBe("https://loja1.usebrasko.com.br");
  });
});
