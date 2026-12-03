import { describe, expect, it } from "vitest";

import { DEFAULT_BOT_MESSAGES, previewBotText, randomDelayMs, renderBotText, resolveBotMessages } from "./bot-messages";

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

describe("carrinho abandonado", () => {
  it("troca {cupom} e {desconto}", () => {
    expect(renderBotText("Oi {nome}! Use {cupom} e ganhe {desconto}.", { nome: "Ana", cupom: "CARRINHO-AB12C", desconto: "10%" })).toBe(
      "Oi Ana! Use CARRINHO-AB12C e ganhe 10%.",
    );
  });
  it("padrões: ligado, 10 min, sem cupom", () => {
    expect(DEFAULT_BOT_MESSAGES).toMatchObject({ cartEnabled: true, cartDelayMin: 10, cartCouponPercent: 0 });
  });
  it("rejeita desconto acima de 50% e volta aos padrões", () => {
    expect(resolveBotMessages({ cartCouponPercent: 90 })).toEqual(DEFAULT_BOT_MESSAGES);
  });
});

describe("{atendente}", () => {
  it("troca pelo nome configurado e cai em Malu quando vazio", () => {
    expect(renderBotText("Aqui é a {atendente}!", { atendente: "Duda" })).toBe("Aqui é a Duda!");
    expect(renderBotText("Aqui é a {atendente}!", {})).toBe("Aqui é a Malu!");
  });

  it("nome vazio no painel volta ao padrão", () => {
    expect(resolveBotMessages({ attendantName: "   " }).attendantName).toBe("Malu");
    expect(resolveBotMessages({ attendantName: " Duda " }).attendantName).toBe("Duda");
  });
});

describe("espera do carrinho (10–15 min)", () => {
  it("padrão 10–15 e sorteio dentro da faixa", () => {
    expect(DEFAULT_BOT_MESSAGES.cartDelayMin).toBe(10);
    expect(DEFAULT_BOT_MESSAGES.cartDelayMaxMin).toBe(15);
    expect(randomDelayMs(10, 15, () => 0)).toBe(10 * 60_000);
    expect(randomDelayMs(10, 15, () => 0.999)).toBeLessThanOrEqual(15 * 60_000);
  });

  it("configuração antiga (só o mínimo) não volta tudo ao padrão", () => {
    const m = resolveBotMessages({ cartDelayMin: 30, reopenText: "Oi" });
    expect(m.cartDelayMin).toBe(30);
    expect(m.cartDelayMaxMin).toBe(30);
    expect(m.reopenText).toBe("Oi");
  });
});

describe("previewBotText", () => {
  it("troca as variáveis por valores de exemplo", () => {
    expect(previewBotText("Oi {nome}! Aqui é a {atendente}. {abertura}", "x", "Lu")).toBe(
      "Oi Maria! Aqui é a Lu. Por enquanto abrimos hoje às 18h.",
    );
  });
  it("usa o texto padrão quando está em branco", () => {
    expect(previewBotText("   ", "Oi {nome}!", "Malu")).toBe("Oi Maria!");
  });
  it("sem nome da atendente cai em Malu", () => {
    expect(previewBotText("{atendente}", "x", "")).toBe("Malu");
  });
});

describe("variável {loja}", () => {
  it("troca pelo nome da loja", () => {
    expect(renderBotText("Já abrimos aqui na {loja} 🔥", { loja: "Burger do Zé" })).toBe("Já abrimos aqui no Burger do Zé 🔥");
  });
  it("sem nome usa um texto neutro (nunca deixa a chave nem outra marca)", () => {
    expect(renderBotText("Já abrimos aqui na {loja}!", {})).toBe("Já abrimos aqui na nossa loja!");
  });
  it("o texto padrão de reabertura não cita nenhuma marca fixa", async () => {
    const { DEFAULT_REOPEN_TEXT } = await import("./bot-messages");
    expect(DEFAULT_REOPEN_TEXT).toContain("{loja}");
    expect(DEFAULT_REOPEN_TEXT).not.toMatch(/Passaporte/i);
  });
  it("a prévia usa o nome real da loja quando informado", () => {
    expect(previewBotText("Aqui na {loja}", "x", "Malu", "Burger do Zé")).toBe("Aqui no Burger do Zé");
    expect(previewBotText("Aqui na {loja}", "x", "Malu")).toBe("Aqui na Sua Loja");
  });
});

describe("storePhrase (como citar a loja nos modelos)", () => {
  it("vazia por padrão e guardada sem espaços duplicados", () => {
    expect(DEFAULT_BOT_MESSAGES.storePhrase).toBe("");
    expect(resolveBotMessages({ storePhrase: "  do   Passaporte Burguer " }).storePhrase).toBe("do Passaporte Burguer");
  });
  it("configuração antiga, sem o campo, continua válida", () => {
    expect(resolveBotMessages({ attendantName: "Ana" }).storePhrase).toBe("");
  });
  it("acima de 60 caracteres volta ao padrão da casa (configuração inválida)", () => {
    expect(resolveBotMessages({ storePhrase: "x".repeat(61) })).toEqual(DEFAULT_BOT_MESSAGES);
  });
});
