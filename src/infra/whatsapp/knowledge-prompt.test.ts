import { describe, expect, it, vi } from "vitest";

vi.mock("@/infra/db", () => ({ db: {} }));

import { buildSystemPrompt } from "./agent";

const store = { statusText: "Aberta agora.", rulesText: "Regras." };
const ctx = (knowledgeText?: string) =>
  ({
    customer: { isRegistered: false },
    session: {},
    menu: { categories: [] },
    store: { ...store, ...(knowledgeText ? { knowledgeText } : {}) },
  }) as never;

describe("base de conhecimento no prompt", () => {
  it("inclui a seção só quando a loja escreveu algo", () => {
    const withKb = buildSystemPrompt({ context: ctx("- Aceitam vale-refeição?: Sim, Alelo.") });
    expect(withKb).toContain("BASE DE CONHECIMENTO DA CASA");
    expect(withKb).toContain("- Aceitam vale-refeição?: Sim, Alelo.");
    expect(withKb).toMatch(/\n\nSAUDAÇÃO\n/);

    const without = buildSystemPrompt({ context: ctx() });
    expect(without).not.toContain("BASE DE CONHECIMENTO DA CASA");
    expect(without).toMatch(/\n\nSAUDAÇÃO\n/);
  });
});
