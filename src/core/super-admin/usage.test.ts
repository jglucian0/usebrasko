import { describe, expect, it } from "vitest";

import { templateUsageProvider } from "@/core/whatsapp/templates";

import { buildUsageCards, geminiCost, geminiPrice, percentOf, usageConfig, usageLevel, usageMonth, type UsageRow, type UsageSnapshot } from "./usage";

const AT = new Date("2026-12-04T12:00:00Z");
const config = usageConfig({ USAGE_USD_BRL: "5" });
const row = (provider: UsageRow["provider"], values: Partial<UsageRow>): UsageRow => ({ provider, quantity: 0, inputTokens: 0, outputTokens: 0, costMicroUsd: 0, paidCostMicroUsd: 0, ...values });
const snapshot = (values: Partial<UsageSnapshot> = {}): UsageSnapshot => ({ rows: [], mapTiles: 0, activeStores: 2, neon: { ok: false, reason: "NOT_CONFIGURED" }, ...values });
const cards = (values?: Partial<UsageSnapshot>) => Object.fromEntries(buildUsageCards(snapshot(values), config).map((c) => [c.id, c]));
const plain = (text: string) => text.replace(/ /g, " ");

describe("custo do Gemini", () => {
  it("soma entrada, resposta e pensamento pelo preço do modelo, em micro-dólares", () => {
    expect(geminiCost("models/gemini-2.5-flash", { promptTokenCount: 1000, candidatesTokenCount: 100, thoughtsTokenCount: 100 }, AT)).toEqual({ inputTokens: 1000, outputTokens: 200, costMicroUsd: 800 });
  });
  it("modelo desconhecido usa o preço mais caro e valores inválidos contam zero", () => {
    expect(geminiPrice("gemini-novo", AT)).toEqual({ input: 1.5, output: 7.5 });
    expect(geminiCost("gemini-2.5-flash", { promptTokenCount: -5, candidatesTokenCount: Number.NaN }, AT).costMicroUsd).toBe(0);
  });
  it("o 3.8 Flash muda de preço em 2027", () => {
    expect(geminiPrice("gemini-3.8-flash", AT).input).toBe(0.75);
    expect(geminiPrice("gemini-3.8-flash", new Date("2027-01-01T00:00:00Z")).input).toBe(1.5);
  });
});

describe("configuração", () => {
  it("padrões e troca por ambiente (aceita vírgula; inválido vale o padrão)", () => {
    expect(usageConfig({})).toMatchObject({ geminiBudgetCents: 3500, resendLimit: 3000, whatsappFreePerStore: 1000, whatsappAuthMicroBrl: 35_000 });
    expect(usageConfig({ GEMINI_MONTHLY_BUDGET_BRL: "50,5", USAGE_USD_BRL: "abc" })).toMatchObject({ geminiBudgetCents: 5050, usdBrl: 5.5 });
  });
});

describe("percentual e situação", () => {
  it("passa de 100% e classifica", () => {
    expect(percentOf(4500, 3000)).toBe(150);
    expect([79.9, 80, 100, 100.1].map(usageLevel)).toEqual(["OK", "WARN", "WARN", "OVER"]);
    expect(usageLevel(percentOf(1, 0))).toBe("OVER");
    expect(percentOf(0, 0)).toBe(0);
  });
  it("mês em UTC", () => expect(usageMonth(AT)).toBe("2026-12"));
});

describe("cartões", () => {
  it("sem consumo: tudo zerado e o Neon sem número inventado", () => {
    const all = cards();
    expect(Object.keys(all)).toEqual(["arcgis", "gemini", "whatsapp", "resend", "neon"]);
    expect(all.resend).toMatchObject({ percent: 0, excess: null, costCents: 0 });
    expect(all.neon).toMatchObject({ available: false, used: "sem dados" });
  });
  it("Gemini em reais contra o orçamento", () => {
    const { gemini } = cards({ rows: [row("gemini", { quantity: 10, costMicroUsd: 8_400_000 })] });
    expect(plain(gemini.used)).toBe("R$ 42,00");
    expect(gemini).toMatchObject({ percent: 120, level: "OVER", costCents: 4200 });
    expect(plain(gemini.excess!)).toBe("R$ 7,00");
  });
  it("WhatsApp: franquia por loja ativa, marketing fora dela", () => {
    const { whatsapp } = cards({ rows: [row("whatsapp_auth", { quantity: 2100 }), row("whatsapp_marketing", { quantity: 900 })] });
    expect(whatsapp).toMatchObject({ used: "2.100 mensagens", limit: "2.000 mensagens", excess: "100 mensagens", costCents: 7350, percent: 105 });
  });
  it("excedente de e-mail e de mapa custa só o que passou", () => {
    const all = cards({ rows: [row("resend", { quantity: 5000 })], mapTiles: 2_100_000 });
    expect(all.resend).toMatchObject({ excess: "2.000 e-mails", costCents: 900 });
    expect(all.arcgis).toMatchObject({ excess: "100.000 quadros", costCents: 7500 });
  });
  it("Neon em CU-horas", () => {
    const { neon } = cards({ neon: { ok: true, computeSeconds: 200 * 3600, periodStart: "2026-12-01T00:00:00Z" } });
    expect(neon).toMatchObject({ used: "200 CU-h", percent: 200, excess: "100 CU-h", costCents: 5300 });
  });
});

describe("categoria do modelo disparado", () => {
  it("pelo nome configurado; fora do catálogo conta como marketing", () => {
    expect(templateUsageProvider("brasko_saldo", { WHATSAPP_TEMPLATE_MILES_EXPIRY: "brasko_saldo" })).toBe("whatsapp_marketing");
    expect(templateUsageProvider("qualquer", {})).toBe("whatsapp_marketing");
  });
});
