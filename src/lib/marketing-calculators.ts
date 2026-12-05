/**
 * Calculadoras do site institucional (lucro recuperado do marketplace e CMV). Funções puras; dinheiro sempre em
 * centavos inteiros.
 */

/* ------------------------------------------------------------------ Planos e lucro recuperado */

export type SitePlan = {
  id: string;
  name: string;
  summary: string;
  /** Faturamento mensal máximo atendido pelo plano; nulo = sem teto (o último). */
  maxRevenueCents: number | null;
  /** Mensalidade fixa; nula = sob consulta (sem ela não há payback, e o ganho é a comissão antes da mensalidade). */
  monthlyPriceCents: number | null;
  /** Mensalidade proporcional ao faturamento do mês, em pontos-base (350 = 3,5%). Quando existe, vale no lugar da fixa. */
  revenueShareBps?: number;
};

export type ProfitInput = {
  /** Faturamento mensal no delivery. */
  revenueCents: number;
  /** Comissão paga hoje no aplicativo, em %. */
  ratePercent: number;
  /** Valor médio de um pedido. */
  ticketCents: number;
};

export type ProfitResult = {
  plan: SitePlan;
  /** O que sai em comissão por mês hoje. */
  commissionCents: number;
  planPriceCents: number | null;
  /** Comissão menos a mensalidade (quando conhecida). Pode ser negativa: não escondemos. */
  monthlyGainCents: number;
  yearlyGainCents: number;
  /** Comissão que um pedido médio deixa de pagar no canal próprio. */
  commissionPerOrderCents: number;
  /** Pedidos diretos que cobrem a mensalidade. Nulo sem mensalidade publicada ou sem comissão por pedido. */
  paybackOrders: number | null;
};

export function recommendPlan(revenueCents: number, plans: readonly SitePlan[]): SitePlan {
  const plan = plans.find((p) => p.maxRevenueCents === null || revenueCents <= p.maxRevenueCents) ?? plans[plans.length - 1];
  if (!plan) throw new Error("Nenhum plano cadastrado.");
  return plan;
}

const safeCents = (value: number) => (Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0);

/**
 * Mensalidade do plano para um faturamento: proporcional quando a faixa é percentual (sempre em reais inteiros,
 * arredondada para cima: R$ 262,50 vira R$ 263), senão a fixa (ou nula).
 */
export function planPrice(revenueCents: number, plan: SitePlan): number | null {
  return plan.revenueShareBps === undefined ? plan.monthlyPriceCents : Math.ceil((safeCents(revenueCents) * plan.revenueShareBps) / 1_000_000) * 100;
}

export function simulateProfit(input: ProfitInput, plans: readonly SitePlan[]): ProfitResult {
  const revenue = safeCents(input.revenueCents);
  const rate = Number.isFinite(input.ratePercent) ? Math.min(100, Math.max(0, input.ratePercent)) : 0;
  const plan = recommendPlan(revenue, plans);
  const commissionCents = Math.round((revenue * rate) / 100);
  const commissionPerOrderCents = Math.round((safeCents(input.ticketCents) * rate) / 100);
  const price = planPrice(revenue, plan);
  const monthlyGainCents = commissionCents - (price ?? 0);
  return {
    plan,
    commissionCents,
    planPriceCents: price,
    monthlyGainCents,
    yearlyGainCents: monthlyGainCents * 12,
    commissionPerOrderCents,
    paybackOrders: price === null || commissionPerOrderCents === 0 ? null : Math.ceil(price / commissionPerOrderCents),
  };
}

/* ------------------------------------------------------------------ Lucro recuperado: comissão + recompra da base */

/** Cenário de recompra: fatia da base que faz UM pedido a mais no mês. É hipótese, não resultado medido. */
export type RepurchaseScenario = { minPercent: number; maxPercent: number };

export type RecoveredProfitInput = ProfitInput & {
  /** Clientes que já compraram na loja. */
  activeCustomers: number;
};

export type RecoveredProfitResult = {
  plan: SitePlan;
  planPriceCents: number | null;
  /** Pedidos diretos cuja comissão poupada cobre a mensalidade. Nulo sem mensalidade ou sem comissão. */
  paybackOrders: number | null;
  /** Comissão de aplicativo que deixa de sair do caixa por mês. */
  commissionCents: number;
  /** Pedidos e vendas a mais no cenário conservador (o piso). É faturamento, não lucro. */
  extraOrders: number;
  repurchaseCents: number;
  /** Vendas a mais no cenário de cima, mostrado só como referência. */
  repurchaseUpperCents: number;
  /** Comissão mais vendas do piso, menos a mensalidade quando publicada. É o número em destaque. */
  monthlyCents: number;
  yearlyCents: number;
  /** A recompra do cenário passaria do faturamento informado: provavelmente a base está superestimada. */
  baseLooksLarge: boolean;
};

const clampPercent = (value: number) => (Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0);

export function simulateRecoveredProfit(input: RecoveredProfitInput, plans: readonly SitePlan[], scenario: RepurchaseScenario): RecoveredProfitResult {
  const { plan, planPriceCents, commissionCents, paybackOrders } = simulateProfit(input, plans);
  const customers = Number.isFinite(input.activeCustomers) ? Math.max(0, Math.floor(input.activeCustomers)) : 0;
  const ticket = safeCents(input.ticketCents);
  /* Arredonda para baixo: nunca prometemos meio pedido. */
  const orders = (percent: number) => Math.floor((customers * clampPercent(percent)) / 100);
  const extraOrders = orders(scenario.minPercent);
  const repurchaseCents = extraOrders * ticket;
  const repurchaseUpperCents = orders(scenario.maxPercent) * ticket;
  const monthlyCents = commissionCents + repurchaseCents - (planPriceCents ?? 0);
  return {
    plan,
    planPriceCents,
    paybackOrders,
    commissionCents,
    extraOrders,
    repurchaseCents,
    repurchaseUpperCents,
    monthlyCents,
    yearlyCents: monthlyCents * 12,
    baseLooksLarge: repurchaseUpperCents > safeCents(input.revenueCents),
  };
}

/* ------------------------------------------------------------------ CMV */

export type CmvInput = {
  openingStockCents: number;
  purchasesCents: number;
  closingStockCents: number;
  revenueCents: number;
};

export type CmvLevel = "IDEAL" | "ATTENTION" | "ALERT";

export type CmvResult = {
  /** Estoque inicial + compras - estoque final. */
  cmvCents: number;
  /** CMV sobre a receita, com 1 casa. Nulo sem receita ou com números incoerentes. */
  percent: number | null;
  level: CmvLevel | null;
  /** Estoque final maior que inicial + compras: algum número está errado. */
  inconsistent: boolean;
  /** Quanto a margem ganharia por mês se o CMV voltasse ao teto ideal. Zero quando já está nele. */
  recoverableCents: number;
};

/** Faixas do diagnóstico: até 28% ideal; acima disso e até 35% atenção; acima de 35% alerta. */
export const CMV_IDEAL_MAX = 28;
export const CMV_ATTENTION_MAX = 35;

export function cmvLevel(percent: number): CmvLevel {
  if (percent <= CMV_IDEAL_MAX) return "IDEAL";
  return percent <= CMV_ATTENTION_MAX ? "ATTENTION" : "ALERT";
}

export function calculateCmv(input: CmvInput): CmvResult {
  const cmvCents = input.openingStockCents + input.purchasesCents - input.closingStockCents;
  const inconsistent = cmvCents < 0;
  if (inconsistent || input.revenueCents <= 0) return { cmvCents, percent: null, level: null, inconsistent, recoverableCents: 0 };
  /* Arredonda antes de classificar: o semáforo nunca contradiz o número mostrado. */
  const percent = Math.round((cmvCents * 1000) / input.revenueCents) / 10;
  const level = cmvLevel(percent);
  const recoverableCents = level === "IDEAL" ? 0 : cmvCents - Math.round((input.revenueCents * CMV_IDEAL_MAX) / 100);
  return { cmvCents, percent, level, inconsistent, recoverableCents };
}
