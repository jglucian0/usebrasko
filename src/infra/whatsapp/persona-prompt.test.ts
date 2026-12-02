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
