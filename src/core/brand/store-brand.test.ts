import { describe, expect, it } from "vitest";

import { buildStoreBrand, cityFromAddress, legalContactFromBrand, originFromHost, PLATFORM_BRAND, panelUsesOwnBrand } from "./store-brand";

describe("buildStoreBrand", () => {
  it("a loja de marca própria mantém os textos editoriais", () => {
    const brand = buildStoreBrand({ name: "Passaporte Burguer", slug: "passaporteburguer", address: null, flagship: true });
    expect(brand.title).toContain("Smash Delivery em Maringá");
    expect(brand.slogan).toContain("visto");
    expect(brand.instagramUrl).toContain("passaporteburguer");
    expect(brand.cnpj).toBe("48.678.564/0001-04");
  });

  it("outra loja nunca herda texto, Instagram ou CNPJ da marca própria", () => {
    const brand = buildStoreBrand({ name: "Pizza do Zé", slug: "pizza-do-ze", address: " Rua A, 10 - Centro ", flagship: false });
    const all = JSON.stringify(brand);
    expect(all).not.toMatch(/passaporte|maring|smash/i);
    expect(brand.name).toBe("Pizza do Zé");
    expect(brand.address).toBe("Rua A, 10 - Centro");
    expect(brand.instagramUrl).toBeNull();
    expect(brand.cnpj).toBeNull();
    expect(brand.description).toContain("Rua A, 10 - Centro");
    expect(brand.mapsQuery).toBe("Pizza do Zé Rua A, 10 - Centro");
  });

  it("sem endereço a descrição não inventa lugar", () => {
    const brand = buildStoreBrand({ name: "Loja Teste", slug: "loja-teste", address: "  ", flagship: false });
    expect(brand.address).toBeNull();
    expect(brand.description).toBe("Peça na Loja Teste: cardápio online com entrega e retirada, sem fila.");
  });

  it("nome longo é encurtado só no nome do app instalado", () => {
    const brand = buildStoreBrand({ name: "Hamburgueria Artesanal do Bairro", slug: "ha", address: null, flagship: false });
    expect(brand.appShortName.length).toBeLessThanOrEqual(18);
    expect(brand.name).toBe("Hamburgueria Artesanal do Bairro");
  });
});

describe("marca do painel", () => {
  it("só o plano de marca própria (white label) usa a marca da loja no painel; as demais, a Brasko", () => {
    expect(panelUsesOwnBrand(true)).toBe(true);
    expect(panelUsesOwnBrand(false)).toBe(false);
    expect(PLATFORM_BRAND.name).toBe("Brasko");
  });
});

describe("cityFromAddress", () => {
  it("pega cidade e UF do fim do endereço", () => {
    expect(cityFromAddress("Av. São Paulo, 123 - Zona 07, Maringá - PR")).toBe("Maringá - PR");
    expect(cityFromAddress("Rua A, 10, Londrina/pr")).toBe("Londrina - PR");
  });

  it("sem UF no fim não adivinha", () => {
    expect(cityFromAddress("Rua A, 10 - Centro")).toBeNull();
    expect(cityFromAddress(null)).toBeNull();
  });
});

describe("legalContactFromBrand", () => {
  it("loja comum não leva CNPJ, Instagram nem cidade da marca própria", () => {
    const brand = buildStoreBrand({ name: "Pizza do Zé", slug: "pizza-do-ze", address: null, flagship: false });
    expect(legalContactFromBrand(brand, "(44) 99999-0000")).toEqual({ company: "Pizza do Zé", cnpj: null, city: null, instagram: null, whatsapp: "5544999990000", accountArea: "Meus pedidos" });
  });
});

describe("originFromHost", () => {
  it("https em endereço público e http em localhost", () => {
    expect(originFromHost("Loja1.Brasko.com.br")).toBe("https://loja1.brasko.com.br");
    expect(originFromHost("loja1.localhost:3000")).toBe("http://loja1.localhost:3000");
  });

  it("host vazio ou estranho não vira endereço", () => {
    expect(originFromHost("")).toBeNull();
    expect(originFromHost(null)).toBeNull();
    expect(originFromHost("a b/c")).toBeNull();
  });
});
