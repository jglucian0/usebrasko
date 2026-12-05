/**
 * Consumo mensal das APIs externas e custo estimado (painel do operador). Regra PURA.
 *
 * Os contadores guardam custo em micro-dólares (1 US$ = 1.000.000), inteiro: uma chamada de IA custa fração de centavo.
 * O que se mostra é centavo inteiro de real. Preços e cotas são ESTIMATIVAS de tabela, todos trocáveis por variável de
 * ambiente; a fatura do provedor é a verdade.
 */

export type UsageProvider = "gemini" | "whatsapp_auth" | "whatsapp_utility" | "whatsapp_marketing" | "resend";

export type UsageRow = {
  provider: UsageProvider;
  quantity: number;
  inputTokens: number;
  outputTokens: number;
  costMicroUsd: number;
  /** Parte do custo que passou pela chave paga do Gemini (a única que gera fatura). */
  paidCostMicroUsd: number;
};

/** Mês de referência em UTC, ex.: "2026-12". */
export const usageMonth = (date: Date) => date.toISOString().slice(0, 7);

/* ------------------------------------------------------------------ Gemini */

type TokenPrice = { input: number; output: number };

/** US$ por 1 milhão de tokens (tabela pública consultada em dez/2026). */
const GEMINI_PRICES: Record<string, TokenPrice> = {
  "gemini-2.0-flash": { input: 0.1, output: 0.4 },
  "gemini-2.5-flash-lite": { input: 0.1, output: 0.4 },
  "gemini-2.5-flash": { input: 0.3, output: 2.5 },
  "gemini-3.1-flash-lite": { input: 0.25, output: 1.5 },
  "gemini-3.5-flash-lite": { input: 0.3, output: 2.5 },
  "gemini-3.8-flash": { input: 0.75, output: 3.75 },
};
/** O 3.8 Flash sai do preço de lançamento em 2027. */
const FLASH_38_FROM_2027: TokenPrice = { input: 1.5, output: 7.5 };
/** Modelo fora da tabela: o preço mais caro, para o painel nunca subestimar. */
const UNKNOWN_MODEL: TokenPrice = FLASH_38_FROM_2027;

export function geminiPrice(model: string, at: Date): TokenPrice {
  const id = model.trim().replace(/^models\//, "");
  if (id === "gemini-3.8-flash" && at.getUTCFullYear() >= 2027) return FLASH_38_FROM_2027;
  return GEMINI_PRICES[id] ?? UNKNOWN_MODEL;
}

export type GeminiUsageMetadata = { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };

const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0);

/** Tokens de "pensamento" são cobrados como saída, então entram junto. Preço por milhão de tokens = micro-US$ por token. */
export function geminiCost(model: string, usage: GeminiUsageMetadata, at: Date): { inputTokens: number; outputTokens: number; costMicroUsd: number } {
  const inputTokens = count(usage.promptTokenCount);
  const outputTokens = count(usage.candidatesTokenCount) + count(usage.thoughtsTokenCount);
  const price = geminiPrice(model, at);
  return { inputTokens, outputTokens, costMicroUsd: Math.round(inputTokens * price.input + outputTokens * price.output) };
}

/* ------------------------------------------------------------------ Configuração */

export type UsageConfig = {
  usdBrl: number;
  geminiBudgetCents: number;
  mapTileLimit: number;
  mapTileUsdPerThousand: number;
  whatsappFreePerStore: number;
  whatsappAuthMicroBrl: number;
  whatsappMarketingMicroBrl: number;
  resendLimit: number;
  resendUsdPerThousand: number;
  neonCuHourLimit: number;
  neonUsdPerCuHour: number;
};

type Env = Record<string, string | undefined>;

/** Número não negativo vindo do ambiente; vazio ou inválido vale o padrão. Aceita vírgula decimal. */
function envNumber(env: Env, name: string, fallback: number): number {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw.replace(",", "."));
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

export function usageConfig(env: Env): UsageConfig {
  return {
    usdBrl: envNumber(env, "USAGE_USD_BRL", 5.5),
    geminiBudgetCents: Math.round(envNumber(env, "GEMINI_MONTHLY_BUDGET_BRL", 35) * 100),
    mapTileLimit: envNumber(env, "USAGE_ARCGIS_FREE_TILES", 2_000_000),
    mapTileUsdPerThousand: envNumber(env, "USAGE_ARCGIS_USD_PER_1000_TILES", 0.15),
    whatsappFreePerStore: envNumber(env, "USAGE_WHATSAPP_FREE_PER_STORE", 1_000),
    whatsappAuthMicroBrl: Math.round(envNumber(env, "USAGE_WHATSAPP_AUTH_BRL", 0.035) * 1_000_000),
    whatsappMarketingMicroBrl: Math.round(envNumber(env, "USAGE_WHATSAPP_MARKETING_BRL", 0.35) * 1_000_000),
    resendLimit: envNumber(env, "USAGE_RESEND_FREE_EMAILS", 3_000),
    resendUsdPerThousand: envNumber(env, "USAGE_RESEND_USD_PER_1000", 0.9),
    neonCuHourLimit: envNumber(env, "USAGE_NEON_FREE_CU_HOURS", 100),
    neonUsdPerCuHour: envNumber(env, "USAGE_NEON_USD_PER_CU_HOUR", 0.106),
  };
}

/* ------------------------------------------------------------------ Cartões */

export type UsageLevel = "OK" | "WARN" | "OVER";

export type UsageCard = {
  id: "arcgis" | "gemini" | "whatsapp" | "resend" | "neon";
  title: string;
  /** Falso quando não há como medir (sem credencial ou provedor fora do ar): sem número inventado. */
  available: boolean;
  used: string;
  limit: string;
  /** Pode passar de 100. */
  percent: number;
  level: UsageLevel;
  /** Quanto passou da cota, já escrito; nulo dentro dela. */
  excess: string | null;
  costCents: number;
  costLabel: string;
  notes: string[];
};

export type NeonUsage = { ok: true; computeSeconds: number; periodStart: string | null } | { ok: false; reason: "NOT_CONFIGURED" | "UNAVAILABLE" };

export type UsageSnapshot = { rows: UsageRow[]; mapTiles: number; activeStores: number; neon: NeonUsage };

export const percentOf = (used: number, limit: number) => (limit > 0 ? Math.round((used * 1000) / limit) / 10 : used > 0 ? 100.1 : 0);

export const usageLevel = (percent: number): UsageLevel => (percent > 100 ? "OVER" : percent >= 80 ? "WARN" : "OK");

const int = (n: number) => Math.round(n).toLocaleString("pt-BR");
const decimal = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
export const brl = (cents: number) => `R$ ${(cents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const usdMicroToCents = (micro: number, usdBrl: number) => Math.round((micro * usdBrl) / 10_000);
const usdToCents = (usd: number, usdBrl: number) => Math.round(usd * usdBrl * 100);

function card(base: Pick<UsageCard, "id" | "title" | "costCents" | "costLabel" | "notes">, used: number, limit: number, format: (n: number) => string): UsageCard {
  const percent = percentOf(used, limit);
  return { ...base, available: true, used: format(used), limit: format(limit), percent, level: usageLevel(percent), excess: used > limit ? format(used - limit) : null };
}

export function buildUsageCards(snapshot: UsageSnapshot, config: UsageConfig): UsageCard[] {
  const row = (provider: UsageProvider): UsageRow => snapshot.rows.find((r) => r.provider === provider) ?? { provider, quantity: 0, inputTokens: 0, outputTokens: 0, costMicroUsd: 0, paidCostMicroUsd: 0 };

  const tiles = snapshot.mapTiles;
  const arcgis = card(
    {
      id: "arcgis",
      title: "ArcGIS Location (mapa de satélite)",
      costCents: usdToCents((Math.max(0, tiles - config.mapTileLimit) / 1000) * config.mapTileUsdPerThousand, config.usdBrl),
      costLabel: "Excedente estimado",
      notes: ["Conta os quadros de mapa informados pelos navegadores. O sistema não faz busca de endereço pela ArcGIS.", "Com a cobrança por uso desligada na Esri, ao esgotar a cota o serviço para em vez de cobrar."],
    },
    tiles,
    config.mapTileLimit,
    (n) => `${int(n)} quadros`,
  );

  const ai = row("gemini");
  const aiCents = usdMicroToCents(ai.costMicroUsd, config.usdBrl);
  const gemini = card(
    {
      id: "gemini",
      title: "Gemini (IA)",
      costCents: aiCents,
      costLabel: "Custo estimado a preço de tabela",
      notes: [
        `${int(ai.quantity)} chamadas · ${int(ai.inputTokens)} tokens de entrada · ${int(ai.outputTokens)} de saída`,
        `Pela chave paga: ${brl(usdMicroToCents(ai.paidCostMicroUsd, config.usdBrl))}. O resto passou por chaves tratadas como gratuitas.`,
      ],
    },
    aiCents,
    config.geminiBudgetCents,
    brl,
  );

  const auth = row("whatsapp_auth").quantity + row("whatsapp_utility").quantity;
  const marketing = row("whatsapp_marketing").quantity;
  const franchise = config.whatsappFreePerStore * snapshot.activeStores;
  const whatsapp = card(
    {
      id: "whatsapp",
      title: "WhatsApp (autenticação e utilidade)",
      costCents: Math.round((auth * config.whatsappAuthMicroBrl) / 10_000),
      costLabel: "Custo estimado dos disparos",
      notes: [
        `Franquia: ${int(config.whatsappFreePerStore)} por loja ativa × ${int(snapshot.activeStores)}.`,
        `Modelos de marketing, fora da franquia: ${int(marketing)} (cerca de ${brl(Math.round((marketing * config.whatsappMarketingMicroBrl) / 10_000))}, na conta de cada loja).`,
      ],
    },
    auth,
    franchise,
    (n) => `${int(n)} mensagens`,
  );

  const emails = row("resend").quantity;
  const resend = card(
    {
      id: "resend",
      title: "Resend (e-mail)",
      costCents: usdToCents((Math.max(0, emails - config.resendLimit) / 1000) * config.resendUsdPerThousand, config.usdBrl),
      costLabel: "Excedente estimado",
      notes: ["Conta um e-mail por destinatário aceito pela Resend."],
    },
    emails,
    config.resendLimit,
    (n) => `${int(n)} e-mails`,
  );

  return [arcgis, gemini, whatsapp, resend, neonCard(snapshot.neon, config)];
}

function neonCard(neon: NeonUsage, config: UsageConfig): UsageCard {
  const title = "Neon (banco de dados)";
  if (!neon.ok) {
    const note = neon.reason === "NOT_CONFIGURED" ? "Defina NEON_API_KEY e NEON_PROJECT_ID para ler o consumo." : "A API do Neon não respondeu. Abra de novo em instantes.";
    return { id: "neon", title, available: false, used: "sem dados", limit: `${decimal(config.neonCuHourLimit)} CU-h`, percent: 0, level: "OK", excess: null, costCents: 0, costLabel: "Excedente estimado", notes: [note] };
  }
  const hours = neon.computeSeconds / 3600;
  const since = neon.periodStart ? ` Período do Neon iniciado em ${neon.periodStart.slice(0, 10).split("-").reverse().join("/")}.` : "";
  return card(
    { id: "neon", title, costCents: usdToCents(Math.max(0, hours - config.neonCuHourLimit) * config.neonUsdPerCuHour, config.usdBrl), costLabel: "Excedente estimado", notes: [`Leitura guardada por 6 horas.${since}`] },
    hours,
    config.neonCuHourLimit,
    (n) => `${decimal(n)} CU-h`,
  );
}
