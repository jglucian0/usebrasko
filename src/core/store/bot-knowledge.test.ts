import { describe, expect, it } from "vitest";

import { knowledgeSchema, renderKnowledge, resolveKnowledge, type KnowledgeEntry } from "./bot-knowledge";

const entry = (over: Partial<KnowledgeEntry> = {}): KnowledgeEntry => ({
  id: "a1",
  title: "Aceitam vale-refeição?",
  answer: "Sim, Alelo e Sodexo na entrega.",
  enabled: true,
  ...over,
});

describe("resolveKnowledge", () => {
  it("nulo ou lixo vira lista vazia", () => {
    expect(resolveKnowledge(null)).toEqual([]);
    expect(resolveKnowledge({ x: 1 })).toEqual([]);
    expect(resolveKnowledge([{ id: "x" }])).toEqual([]);
  });
  it("mantém o que é válido", () => {
    expect(resolveKnowledge([entry()])).toEqual([entry()]);
  });
});

describe("knowledgeSchema", () => {
  it("recusa ids repetidos e resposta grande demais", () => {
    expect(knowledgeSchema.safeParse([entry(), entry()]).success).toBe(false);
    expect(knowledgeSchema.safeParse([entry({ answer: "x".repeat(601) })]).success).toBe(false);
  });
});

describe("renderKnowledge", () => {
  it("só entradas ligadas, uma linha cada, sem quebra interna", () => {
    const text = renderKnowledge([entry(), entry({ id: "b", title: "Estacionamento?", answer: "Linha 1\nLinha 2" }), entry({ id: "c", enabled: false })]);
    expect(text).toBe("- Aceitam vale-refeição?: Sim, Alelo e Sodexo na entrega.\n- Estacionamento?: Linha 1 Linha 2");
  });
  it("sem entradas ligadas devolve vazio", () => {
    expect(renderKnowledge([entry({ enabled: false })])).toBe("");
  });
});
