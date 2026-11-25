/**
 * Parametrização tributária e provisão de imposto sobre vendas (conta 2.03). Regra pura.
 *
 * Simplificações assumidas (o contador valida): a base do DAS exclui a receita de produtos monofásicos/ST
 * (a alíquota efetiva informada é aplicada só sobre o que é tributado integralmente) e o destaque de CBS/IBS
 * da transição é informativo: não entra na provisão.
 */

export const TAX_REGIMES = ["SIMPLES_NACIONAL", "MEI", "LUCRO_PRESUMIDO"] as const;
export type TaxRegime = (typeof TAX_REGIMES)[number];

export const TAX_REGIME_LABELS: Record<TaxRegime, string> = {
  SIMPLES_NACIONAL: "Simples Nacional",
  MEI: "MEI",
  LUCRO_PRESUMIDO: "Lucro Presumido",
};

/** Alíquotas-teste da Reforma Tributária (LC 214/2025) para 2026: CBS 0,9% e IBS 0,1%. */
export const RTC_CBS_BPS = 90;
export const RTC_IBS_BPS = 10;

export type TaxSettings = {
  taxRegime: TaxRegime;
  cnaePrincipal: string;
  /** Receita Bruta dos últimos 12 meses, em centavos. */
  rbt12Cents: number;
  /** Alíquota efetiva em pontos-base (450 = 4,50%). */
  effectiveDasRateBps: number;
  enableRtcTransition: boolean;
  /** CSOSN padrão dos produtos (102 = sem permissão de crédito; 500 = ST/monofásico). */
  csosnDefault: string;
  /** NCM padrão (8 dígitos) usado na NFC-e quando o produto não tem o próprio. */
  ncmDefault: string;
  /** Produtos monofásicos / com substituição tributária (saem da base do DAS). */
  monophasicProductIds: string[];
};

const CSOSN_CODES = new Set(["101", "102", "103", "201", "202", "203", "300", "400", "500", "900"]);
export const isValidCsosn = (code: string) => CSOSN_CODES.has(code);

export const DEFAULT_TAX_SETTINGS: TaxSettings = {
  taxRegime: "SIMPLES_NACIONAL",
  cnaePrincipal: "",
  rbt12Cents: 0,
  effectiveDasRateBps: 0,
  enableRtcTransition: false,
  csosnDefault: "102",
  ncmDefault: "",
  monophasicProductIds: [],
};

/** Mescla o que veio do banco com os padrões; valor inválido volta ao padrão. */
export function resolveTaxSettings(raw: unknown): TaxSettings {
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_TAX_SETTINGS;
  const nonNegInt = (v: unknown, fallback: number, max: number) =>
    typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max ? v : fallback;
  return {
    taxRegime: TAX_REGIMES.includes(src.taxRegime as TaxRegime) ? (src.taxRegime as TaxRegime) : d.taxRegime,
    cnaePrincipal: typeof src.cnaePrincipal === "string" ? src.cnaePrincipal.slice(0, 20) : d.cnaePrincipal,
    rbt12Cents: nonNegInt(src.rbt12Cents, d.rbt12Cents, 100_000_000_000),
    effectiveDasRateBps: nonNegInt(src.effectiveDasRateBps, d.effectiveDasRateBps, 10_000),
    enableRtcTransition: src.enableRtcTransition === true,
    csosnDefault: typeof src.csosnDefault === "string" && isValidCsosn(src.csosnDefault) ? src.csosnDefault : d.csosnDefault,
    ncmDefault: typeof src.ncmDefault === "string" && /^\d{8}$/.test(src.ncmDefault) ? src.ncmDefault : d.ncmDefault,
    monophasicProductIds: Array.isArray(src.monophasicProductIds)
      ? [...new Set(src.monophasicProductIds.filter((v): v is string => typeof v === "string"))]
      : d.monophasicProductIds,
  };
}

/* ------------------------------------------------------------------ */
/* Separação da receita do pedido                                      */
/* ------------------------------------------------------------------ */

export type OrderRevenueInput = {
  subtotalCents: number;
  deliveryFeeCents: number;
  discountCents: number;
  /** Soma dos itens (bruta, sem desconto) dos produtos monofásicos/ST. */
  monophasicSubtotalCents: number;
};

/**
 * Receita líquida do pedido dividida em tributada integralmente × monofásica/ST. O desconto é rateado
 * proporcionalmente ao subtotal e o frete é tributado normalmente. A soma sempre fecha com o total.
 */
export function splitOrderRevenue(input: OrderRevenueInput): { normalCents: number; monophasicCents: number } {
  const { subtotalCents, deliveryFeeCents, discountCents } = input;
  const mono = Math.max(0, Math.min(input.monophasicSubtotalCents, subtotalCents));
  const monoDiscount = subtotalCents > 0 ? Math.round((discountCents * mono) / subtotalCents) : 0;
  const monophasicCents = Math.max(0, mono - monoDiscount);
  const net = Math.max(0, subtotalCents + deliveryFeeCents - discountCents);
  return { normalCents: Math.max(0, net - monophasicCents), monophasicCents };
}

/* ------------------------------------------------------------------ */
/* Provisão                                                            */
/* ------------------------------------------------------------------ */

export type OrderTax = {
  taxableBaseCents: number;
  provisionCents: number;
  rtc: { cbsCents: number; ibsCents: number } | null;
};

const bps = (cents: number, rate: number) => Math.round((cents * rate) / 10_000);

export function computeOrderTax(settings: TaxSettings, revenue: { normalCents: number; monophasicCents: number }): OrderTax {
  const taxableBaseCents = revenue.normalCents;
  // MEI paga um DAS fixo por mês (não é percentual da venda): não há provisão por pedido.
  const provisionCents = settings.taxRegime === "MEI" ? 0 : bps(taxableBaseCents, settings.effectiveDasRateBps);
  const total = revenue.normalCents + revenue.monophasicCents;
  const rtc = settings.enableRtcTransition ? { cbsCents: bps(total, RTC_CBS_BPS), ibsCents: bps(total, RTC_IBS_BPS) } : null;
  return { taxableBaseCents, provisionCents, rtc };
}

/* ------------------------------------------------------------------ */
/* Alíquota efetiva pela RBT12 (Simples Nacional, Anexo I)             */
/* ------------------------------------------------------------------ */

/** Faixas do Anexo I: teto da RBT12 (centavos), alíquota nominal (bps) e parcela a deduzir (centavos). */
const ANEXO_I = [
  { upTo: 18_000_000, rateBps: 400, deductionCents: 0 },
  { upTo: 36_000_000, rateBps: 730, deductionCents: 594_000 },
  { upTo: 72_000_000, rateBps: 950, deductionCents: 1_386_000 },
  { upTo: 180_000_000, rateBps: 1070, deductionCents: 2_250_000 },
  { upTo: 360_000_000, rateBps: 1430, deductionCents: 8_730_000 },
  { upTo: 480_000_000, rateBps: 1900, deductionCents: 37_800_000 },
] as const;

/**
 * Alíquota efetiva = (RBT12 × alíquota nominal − parcela a deduzir) / RBT12, em pontos-base, só com inteiros.
 * Nulo sem RBT12 ou acima do teto do Simples (R$ 4,8 mi). É uma sugestão: confira com o contador.
 */
export function effectiveRateFromRbt12(rbt12Cents: number): number | null {
  if (!Number.isInteger(rbt12Cents) || rbt12Cents <= 0) return null;
  const band = ANEXO_I.find((b) => rbt12Cents <= b.upTo);
  if (!band) return null;
  const numerator = rbt12Cents * band.rateBps - band.deductionCents * 10_000;
  return Math.max(0, Math.floor((2 * numerator + rbt12Cents) / (2 * rbt12Cents)));
}
