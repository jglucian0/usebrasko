import { describe, expect, it } from "vitest";

import { defaultLinks, isInternalLink, MAX_LINKS, newLinkId, normalizeLinkUrl, parseLinksPageInput, resolveLinksPage, resolveStoreLinks } from "./links-page";

describe("normalizeLinkUrl", () => {
  it("aceita https, http, tel, mailto e caminho do próprio site", () => {
    expect(normalizeLinkUrl("https://chat.whatsapp.com/FD1c7Kr0DYL7oCJk1CBn15?mode=gi_t")).toBe("https://chat.whatsapp.com/FD1c7Kr0DYL7oCJk1CBn15?mode=gi_t");
    expect(normalizeLinkUrl("http://exemplo.com.br")).toBe("http://exemplo.com.br/");
    expect(normalizeLinkUrl("tel:+554499999999")).toBe("tel:+554499999999");
    expect(normalizeLinkUrl("mailto:oi@loja.com")).toBe("mailto:oi@loja.com");
    expect(normalizeLinkUrl("/cardapio")).toBe("/cardapio");
  });
  it("completa o https quando falta", () => {
    expect(normalizeLinkUrl("chat.whatsapp.com/abc123")).toBe("https://chat.whatsapp.com/abc123");
    expect(normalizeLinkUrl("instagram.com/armazem")).toBe("https://instagram.com/armazem");
  });
  it("recusa esquemas perigosos, espaços, vazio e //", () => {
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "file:///etc/passwd", "//evil.com", "", "  ", "dois palavras", "texto", "ftp://x.com"]) {
      expect(normalizeLinkUrl(bad), bad).toBeNull();
    }
  });
});

const GRUPO = { id: "g1", label: "Grupo loja Manoel Ribas 💚", hint: "", url: "chat.whatsapp.com/FD1c7Kr0DYL7oCJk1CBn15?mode=gi_t", icon: "group", highlight: false };

describe("parseLinksPageInput", () => {
  it("valida e normaliza o endereço de cada link", () => {
    const r = parseLinksPageInput({ avatarUrl: null, links: [GRUPO] });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data.links[0].url).toBe("https://chat.whatsapp.com/FD1c7Kr0DYL7oCJk1CBn15?mode=gi_t");
  });
  it("aponta o link com endereço inválido pelo título", () => {
    const r = parseLinksPageInput({ avatarUrl: null, links: [{ ...GRUPO, url: "javascript:alert(1)" }] });
    expect(r).toEqual({ ok: false, error: expect.stringContaining("Grupo loja Manoel Ribas") });
  });
  it("título vazio e excesso de links são recusados", () => {
    expect(parseLinksPageInput({ avatarUrl: null, links: [{ ...GRUPO, label: "  " }] }).ok).toBe(false);
    const many = Array.from({ length: MAX_LINKS + 1 }, (_, i) => ({ ...GRUPO, id: `g${i}` }));
    expect(parseLinksPageInput({ avatarUrl: null, links: many }).ok).toBe(false);
  });
  it("lista vazia é válida (página só com o logo)", () => {
    expect(parseLinksPageInput({ avatarUrl: null, links: [] }).ok).toBe(true);
  });
});

describe("resolveLinksPage", () => {
  it("nulo e lixo = sem configuração", () => {
    expect(resolveLinksPage(null)).toBeNull();
    expect(resolveLinksPage({ links: "x" })).toBeNull();
  });
  it("lê o salvo", () => {
    expect(resolveLinksPage({ avatarUrl: null, links: [] })).toEqual({ avatarUrl: null, title: null, tagline: null, locationLine: null, infoLine: null, links: [] });
  });
  it("lê os textos do cabeçalho e aceita páginas salvas antes deles existirem", () => {
    expect(resolveLinksPage({ links: [], title: "Armazém e Café" })?.title).toBe("Armazém e Café");
    expect(resolveLinksPage({ links: [] })?.tagline).toBeNull();
  });
});

describe("defaultLinks", () => {
  const input = { phone: "(44) 99999-1234", address: "Rua 7, 951", instagramUrl: "https://www.instagram.com/armazem/" };
  it("monta cardápio (destaque), WhatsApp, mapa e Instagram", () => {
    const links = defaultLinks(input);
    expect(links.map((l) => l.icon)).toEqual(["menu", "whatsapp", "map", "instagram"]);
    expect(links[0]).toMatchObject({ url: "/cardapio", highlight: true });
    expect(links[1].url).toBe("loja:whatsapp");
    const resolved = resolveStoreLinks(links, { phone: input.phone, mapsQuery: "Armazém", hasPhysicalAddress: true });
    expect(resolved[1].url).toContain("https://wa.me/5544999991234");
    expect(resolved[2].url).toContain("google.com/maps");
    expect(links[3].hint).toBe("@armazem");
  });
  it("sem telefone, endereço e Instagram fica só o cardápio", () => {
    expect(defaultLinks({ phone: null, address: null, instagramUrl: null }).map((l) => l.id)).toEqual(["menu"]);
  });
});

describe("auxiliares", () => {
  it("isInternalLink", () => {
    expect(isInternalLink("/")).toBe(true);
    expect(isInternalLink("//x.com")).toBe(false);
    expect(isInternalLink("https://x.com")).toBe(false);
  });
  it("newLinkId não repete", () => {
    expect(newLinkId(["l1", "l2"])).toBe("l3");
    expect(newLinkId(["l1", "l3"]).length).toBeGreaterThan(0);
    expect(["l1", "l3"]).not.toContain(newLinkId(["l1", "l3"]));
  });
});
