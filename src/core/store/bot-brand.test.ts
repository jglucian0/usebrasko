import { describe, expect, it } from "vitest";

import { buildBotBrand, NEUTRAL_BRAND, resolveStorePhrase, startMenuBody, welcomeBackLine, welcomeLine } from "./bot-brand";

describe("buildBotBrand", () => {
  it("a Passaporte mantém os textos de sempre", () => {
    const b = buildBotBrand({ name: "Passaporte Burguer", flagship: true, niche: "HAMBURGUERIA", city: "Maringá - PR" });
    expect(b.intro).toContain("atendente do Passaporte Burguer, hamburgueria artesanal de smash burgers em Maringá-PR");
    expect(b.identity).toContain('"passaporte", "destino", "embarque" e "carimbo"');
    expect(b.of).toBe("do Passaporte Burguer");
    expect(b.cooking).toBe("na chapa");
    expect(b.loyalty).toEqual({ name: "Passaporte", unit: "milhas" });
    expect(welcomeLine(b, "Malu")).toBe("Bem-vindo a bordo do Passaporte Burguer! ✈️");
    expect(startMenuBody(b)).toBe("Escolha o destino de hoje 👇");
    expect(welcomeBackLine(b, true, "João", "bom dia")).toBe("Bom dia, João! Bem-vindo de volta a bordo ✈️");
    expect(welcomeBackLine(b, false, "João", "bom dia")).toBe("Oi de novo, João! ✈️");
  });

  it("outra loja usa o próprio nome, nicho e cidade, sem nenhum traço da Passaporte", () => {
    const b = buildBotBrand({ name: "Divino Burguer", flagship: false, niche: "PIZZARIA", city: "Manoel Ribas - PR", loyalty: { programName: "Divino Club", unitLabel: "pontos" } });
    const all = JSON.stringify([b, welcomeLine(b, "Malu"), startMenuBody(b), welcomeBackLine(b, true, "Ana", "boa noite")]);
    expect(all).not.toMatch(/passaporte|maringá|smash|embarque|destino|carimbo|✈/i);
    expect(b.intro).toBe("atendente do Divino Burguer, pizzaria em Manoel Ribas, atendendo pelo WhatsApp.");
    expect(b.of).toBe("do Divino Burguer");
    expect(b.cooking).toBe("no forno");
    expect(b.loyalty).toEqual({ name: "Divino Club", unit: "pontos" });
    expect(welcomeLine(b, "Malu")).toBe("Aqui é a Malu, do Divino Burguer. Que bom ter você por aqui!");
    expect(startMenuBody(b)).toBe("Escolha seu pedido pelo cardápio 👇");
    expect(b.reviewMessage).toContain("Divino Burguer");
  });

  it("sem nome (loja não carregou): texto neutro, sem marca nenhuma", () => {
    expect(NEUTRAL_BRAND.name).toBeNull();
    expect(JSON.stringify(NEUTRAL_BRAND)).not.toMatch(/passaporte|maringá/i);
    expect(NEUTRAL_BRAND.of).toBe("da loja");
    expect(welcomeLine(NEUTRAL_BRAND, "Malu")).toBe("Aqui é a Malu. Que bom ter você por aqui!");
  });

  it("niche desconhecido cai na hamburgueria", () => {
    expect(buildBotBrand({ name: "X", flagship: false, niche: "???" }).cooking).toBe("na chapa");
  });
});

describe("resolveStorePhrase", () => {
  it("o que o dono escreveu vence (com do/da/de), sem espaços sobrando", () => {
    expect(resolveStorePhrase({ custom: "  da   Padaria Sol ", name: "Padaria Sol", flagship: false })).toBe("da Padaria Sol");
  });
  it("sem frase: a Passaporte usa 'do Passaporte Burguer' e as outras concordam com o nome", () => {
    expect(resolveStorePhrase({ custom: "", name: "Passaporte Burguer", flagship: true })).toBe("do Passaporte Burguer");
    expect(resolveStorePhrase({ custom: null, name: "Divino Burguer", flagship: false })).toBe("do Divino Burguer");
    expect(resolveStorePhrase({ custom: undefined, name: null, flagship: false })).toBe("da loja");
  });
});
