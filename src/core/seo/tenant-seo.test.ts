import { describe, expect, it } from "vitest";

import { buildStoreBrand } from "../brand/store-brand";
import type { CatalogCategory } from "../schemas/product";
import type { OpeningHours } from "../store/opening-hours";
import { serializeJsonLd } from "./json-ld";
import { buildRestaurantJsonLd } from "./restaurant-jsonld";
import { buildStoreBaseMetadata, buildStorePageMetadata, buildStoreSeo, buildStoreSitemap, canonicalOrigin, isCanonicalHost, resolveTenantSeo, toStoredTenantSeo } from "./tenant-seo";

const day = { enabled: true, open: "09:00", close: "18:00" };
const hours = { "0": { ...day, enabled: false }, "1": day, "2": day, "3": day, "4": day, "5": day, "6": day } as OpeningHours;
const categories = [
  { id: "c1", name: "Cafés", products: [{ id: "p1", name: "Espresso", description: "Curto", priceCents: 700, imageUrl: null, isAvailable: true, addonGroups: [] }] },
] as unknown as CatalogCategory[];

const armazemBrand = buildStoreBrand({ name: "Armazém Dona Luiza", slug: "armazem-dona-luiza", address: "Rua 7 de Setembro, 951, Manoel Ribas - PR", flagship: false });
const armazem = buildStoreSeo({
  brand: armazemBrand,
  niche: "CAFETERIA",
  city: "Manoel Ribas - PR",
  categories: ["Cafés", "Lanches", "Empório"],
  hasPhysicalAddress: true,
  logoUrl: "https://cdn.usebrasko.com.br/armazem/logo.webp",
  primaryColor: "#8FA876",
  seo: resolveTenantSeo(null),
  flagshipImage: { url: "/og-image.jpg", alt: "x" },
});
const passaporte = buildStoreSeo({
  brand: buildStoreBrand({ name: "Passaporte Burguer", slug: "passaporteburguer", address: null, flagship: true }),
  niche: "HAMBURGUERIA",
  city: "Maringá - PR",
  categories: ["Burgers"],
  hasPhysicalAddress: true,
  logoUrl: null,
  primaryColor: "#f5a623",
  seo: resolveTenantSeo(null),
  flagshipImage: { url: "/og-image.jpg", alt: "Passaporte" },
});

describe("SEO isolado por loja", () => {
  it("gera título e descrição com nome, cidade, especialidade e categorias", () => {
    expect(armazem.title).toBe("Armazém Dona Luiza — Cardápio Digital & Delivery");
    expect(armazem.description).toBe("Armazém Dona Luiza: cafeteria em Manoel Ribas - PR. Cardápio digital com Cafés, Lanches e Empório. Peça online para entrega ou retirada.");
    expect(armazem.image?.url).toContain("armazem/logo.webp");
    expect(armazem.themeColor).toBe("#8FA876");
  });

  it("nenhum metadado vaza entre as duas lojas", () => {
    const a = JSON.stringify([buildStoreBaseMetadata(armazem, "https://armazem-dona-luiza.usebrasko.com.br", undefined), buildStorePageMetadata(armazem, "https://armazem-dona-luiza.usebrasko.com.br", { path: "/" })]);
    const p = JSON.stringify([buildStoreBaseMetadata(passaporte, "https://passaporteburguer.com.br", undefined), buildStorePageMetadata(passaporte, "https://passaporteburguer.com.br", { path: "/" })]);
    expect(a).not.toMatch(/passaporte|maring|og-image/i);
    expect(p).not.toMatch(/armaz|manoel ribas/i);
    expect(p).toContain("/og-image.jpg");
  });

  it("/cardapio aponta a canônica para a inicial; /links tem a própria", () => {
    const base = "https://loja.usebrasko.com.br";
    expect(buildStorePageMetadata(armazem, base, { path: "/cardapio", title: "Cardápio" }).alternates?.canonical).toBe(`${base}/`);
    expect(buildStorePageMetadata(armazem, base, { path: "/links", title: "Links" }).alternates?.canonical).toBe(`${base}/links`);
  });

  it("campos do operador vencem o texto gerado; rascunho fica fora dos buscadores", () => {
    const seo = buildStoreSeo({
      brand: armazemBrand,
      niche: "CAFETERIA",
      city: null,
      categories: [],
      hasPhysicalAddress: false,
      logoUrl: null,
      primaryColor: "#000000",
      seo: resolveTenantSeo({ title: "Meu título", description: "Minha descrição", ogImageUrl: "https://x.com/c.jpg", hidden: true }),
    });
    expect(seo).toMatchObject({ title: "Meu título", description: "Minha descrição", wideImage: true, indexable: false });
    expect(buildStoreBaseMetadata(seo, "https://a.usebrasko.com.br", undefined).robots).toEqual({ index: false, follow: false });
  });

  it("jsonb vazio, lixo ou imagem sem https não quebram", () => {
    expect(resolveTenantSeo("x")).toEqual({ title: null, description: null, ogImageUrl: null, hidden: false });
    expect(resolveTenantSeo({ ogImageUrl: "javascript:alert(1)" }).ogImageUrl).toBeNull();
    expect(toStoredTenantSeo({ title: " ", description: "", ogImageUrl: "", hidden: false })).toBeNull();
  });

  it("sitemap só tem as URLs públicas da própria loja", () => {
    const map = buildStoreSitemap("https://a.usebrasko.com.br", new Date("2026-12-01T10:00:00Z"));
    expect(map.map((e) => e.url)).toEqual(["https://a.usebrasko.com.br/", "https://a.usebrasko.com.br/cardapio", "https://a.usebrasko.com.br/links"]);
    expect(map[0].lastModified).toEqual(new Date("2026-12-01T10:00:00Z"));
  });
});

describe("endereço canônico", () => {
  const base = { flagship: false, flagshipUrl: "https://www.passaporteburguer.com.br", primaryHost: null } as const;

  it("domínio próprio vence o subdomínio automático", () => {
    const canonical = canonicalOrigin({ ...base, currentOrigin: "https://divino.usebrasko.com.br", target: "SUBDOMAIN", primaryHost: "divinoburguer.com.br" });
    expect(canonical).toBe("https://divinoburguer.com.br");
    expect(isCanonicalHost("https://divino.usebrasko.com.br", canonical)).toBe(false);
    expect(isCanonicalHost("https://www.divinoburguer.com.br", canonical)).toBe(true);
  });

  it("sem domínio próprio vale o subdomínio; desenvolvimento fica em localhost", () => {
    expect(canonicalOrigin({ ...base, currentOrigin: "https://divino.usebrasko.com.br", target: "SUBDOMAIN" })).toBe("https://divino.usebrasko.com.br");
    expect(canonicalOrigin({ ...base, currentOrigin: "http://loja1.localhost:3000", target: "SUBDOMAIN", primaryHost: "x.com.br" })).toBe("http://loja1.localhost:3000");
  });

  it("a marca própria preserva o www histórico", () => {
    const flag = { ...base, flagship: true };
    expect(canonicalOrigin({ ...flag, currentOrigin: "https://passaporteburguer.com.br", target: "DOMAIN", primaryHost: "passaporteburguer.com.br" })).toBe(base.flagshipUrl);
    expect(canonicalOrigin({ ...flag, currentOrigin: "https://algo.workers.dev", target: "DOMAIN" })).toBe(base.flagshipUrl);
  });
});

describe("JSON-LD da loja", () => {
  const input = {
    name: "Armazém Dona Luiza",
    description: armazem.description,
    niche: "CAFETERIA",
    origin: "https://armazem-dona-luiza.usebrasko.com.br",
    image: "/x.webp",
    logo: null,
    publicPhone: "(44) 98888-7777",
    hasPhysicalAddress: true,
    address: { streetAddress: "Rua 7 de Setembro, 951", addressCountry: "BR" },
    geo: { latitude: -24.5, longitude: -51.6 },
    openingHours: hours,
    categories,
  };

  it("usa o tipo do nicho, o telefone público e o cardápio com preço em BRL", () => {
    const data = buildRestaurantJsonLd({ ...input, ...{ ownerPhone: "44911112222" } });
    expect(data["@type"]).toBe("CafeOrCoffeeShop");
    expect(data).toMatchObject({ telephone: "+5544988887777", address: { "@type": "PostalAddress" } });
    expect(JSON.stringify(data)).not.toContain("911112222");
    expect(JSON.stringify(data.hasMenu)).toContain('"price":"7.00","priceCurrency":"BRL"');
    expect(data.potentialAction["@type"]).toBe("OrderAction");
  });

  it("DDD 55 não é confundido com o código do país", () => {
    expect(buildRestaurantJsonLd({ ...input, publicPhone: "55999990000" })).toMatchObject({ telephone: "+5555999990000" });
  });

  it("sem endereço físico: nada de endereço, mapa ou retirada", () => {
    const data = buildRestaurantJsonLd({ ...input, hasPhysicalAddress: false });
    const text = JSON.stringify(data);
    expect(data).not.toHaveProperty("address");
    expect(data).not.toHaveProperty("geo");
    expect(text).not.toMatch(/Rua 7|PickUp/);
  });

  it("texto do cardápio não consegue fechar a tag script", () => {
    const out = serializeJsonLd({ name: "</script><script>alert(1)</script>" });
    expect(out).not.toContain("<");
    expect(JSON.parse(out).name).toBe("</script><script>alert(1)</script>");
  });
});
