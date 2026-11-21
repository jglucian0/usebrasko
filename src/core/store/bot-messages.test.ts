import { describe, expect, it } from "vitest";

import { DEFAULT_BOT_MESSAGES, randomDelayMs, renderBotText, resolveBotMessages } from "./bot-messages";

describe("resolveBotMessages", () => {
  it("usa os padrões quando não há nada salvo", () => {
    expect(resolveBotMessages(null)).toEqual(DEFAULT_BOT_MESSAGES);
  });
  it("completa campos faltantes e mantém os salvos", () => {
    const r = resolveBotMessages({ reopenDelayMinMin: 0, reopenDelayMaxMin: 1 });
    expect(r.reopenDelayMinMin).toBe(0);
    expect(r.reopenDelayMaxMin).toBe(1);
    expect(r.closedEnabled).toBe(true);
  });
  it("volta ao padrão se o valor salvo for inválido", () => {
    expect(resolveBotMessages({ reopenDelayMinMin: 50, reopenDelayMaxMin: 1 })).toEqual(DEFAULT_BOT_MESSAGES);
  });
});

describe("renderBotText", () => {
  it("aplica nome e abertura", () => {
    expect(renderBotText("Oi {nome}! {abertura} Até já", { nome: "Ana", abertura: "Abrimos hoje às 18h." })).toBe(
      "Oi Ana! Abrimos hoje às 18h. Até já",
    );
  });
  it("remove o nome e o espaço quando o cliente é desconhecido", () => {
    expect(renderBotText("Oi {nome}! Abrimos", { nome: null })).toBe("Oi! Abrimos");
  });
  it("não deixa espaço duplo sem horário de abertura", () => {
    expect(renderBotText("Estamos fechados. {abertura} Já volto", { abertura: "" })).toBe("Estamos fechados. Já volto");
  });
});

describe("randomDelayMs", () => {
  it("respeita os limites", () => {
    expect(randomDelayMs(0, 0)).toBe(0);
    expect(randomDelayMs(2, 4, () => 0)).toBe(120_000);
    expect(randomDelayMs(2, 4, () => 1)).toBe(240_000);
  });
});
