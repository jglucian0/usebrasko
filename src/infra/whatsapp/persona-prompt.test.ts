import { describe, expect, it, vi } from "vitest";

vi.mock("@/infra/db", () => ({ db: {} }));

import { buildSystemPrompt } from "./agent";

const ctx = (persona?: unknown) =>
  ({
    customer: { isRegistered: false },
    session: {},
    menu: { categories: [] },
    store: { statusText: "Aberta agora.", rulesText: "Regras.", ...(persona ? { persona } : {}) },
  }) as never;

describe("personalidade no prompt", () => {
  it("sem personalidade configurada, o prompt mantém o jeito histórico (calorosa, 1 emoji no máximo)", () => {
    const p = buildSystemPrompt({ context: ctx() });
    expect(p).toContain("Tom leve, caloroso e simpático");
    expect(p).toContain("No máximo 1 emoji por mensagem");
    expect(p).toContain("Estilo de resposta: objetivo e direto");
    expect(p).not.toContain("PERSONALIDADE ESCRITA PELA LOJA");
  });

  it("troca estilo, tom e emojis, e o texto do dono entra num bloco delimitado ANTES do escopo", () => {
    const p = buildSystemPrompt({
      context: ctx({ style: "CONVERSATIONAL", tone: "PLAYFUL", emojis: "NONE", advanced: { enabled: true, traits: "amiga da casa", quirks: "", humor: "trocadilhos", principles: "" } }),
    });
    expect(p).toContain("Estilo de resposta: conversador");
    expect(p).toContain("Tom brincalhão");
    expect(p).toContain("Não use emojis");
    expect(p).not.toContain("No máximo 1 emoji por mensagem");
    expect(p.indexOf("<personalidade>")).toBeGreaterThan(0);
    expect(p.indexOf("<personalidade>")).toBeLessThan(p.indexOf("ESCOPO (SEU ÚNICO ASSUNTO)"));
    expect(p).toContain("- Humor: trocadilhos");
  });
});

describe("marca da loja no prompt", () => {
  const withBrand = (brand: unknown) =>
    buildSystemPrompt({ context: { customer: { isRegistered: false }, session: {}, menu: { categories: [] }, store: { statusText: "Aberta agora.", rulesText: "Regras.", brand } } as never });

  it("a Passaporte mantém a apresentação, a identidade de viagem e o programa de milhas de sempre", async () => {
    const { buildBotBrand } = await import("@/core/store/bot-brand");
    const p = withBrand(buildBotBrand({ name: "Passaporte Burguer", flagship: true, niche: "HAMBURGUERIA", city: "Maringá - PR" }));
    expect(p).toContain("Você é a Malu, atendente do Passaporte Burguer, hamburgueria artesanal de smash burgers em Maringá-PR");
    expect(p).toContain('"passaporte", "destino", "embarque" e "carimbo"');
    expect(p).toContain("PROGRAMA PASSAPORTE / MILHAS (regras oficiais)");
    expect(p).toContain("pagamento confirmado, está na chapa.");
  });

  it("outra loja não recebe nenhum traço da Passaporte: nome, nicho, cozinha e fidelidade são os dela", async () => {
    const { buildBotBrand } = await import("@/core/store/bot-brand");
    const p = withBrand(buildBotBrand({ name: "Divino Pizza", flagship: false, niche: "PIZZARIA", city: "Manoel Ribas - PR", loyalty: { programName: "Divino Club", unitLabel: "pontos" } }));
    expect(p).toContain("Você é a Malu, atendente da Divino Pizza, pizzaria em Manoel Ribas");
    expect(p).toContain("Você só fala da Divino Pizza:");
    expect(p).toContain("pagamento confirmado, está no forno.");
    expect(p).toContain("PROGRAMA DIVINO CLUB (regras oficiais)");
    expect(p).not.toMatch(/Passaporte|Maringá|smash|embarque|carimbo|na chapa|milhas/i);
  });
});
