/**
 * DRE gerencial (função pura). Duas visões:
 *  - COMPETENCE: lançamentos pela data do fato gerador (`competenceDate`); CMV pode usar inventário.
 *  - CASH: lançamentos pela data de liquidação (`settlementDate` ≤ `asOf`); CMV = compras pagas.
 * Valores em centavos; porcentagens com 2 casas, sempre sobre a Receita Líquida.
 */
import {
  DRE_GROUPS,
  groupSign,
  resultSign,
  type AccountNature,
  type DreGroup,
  type EntryStatus,
} from "./chart-of-accounts";

export type DreBasis = "COMPETENCE" | "CASH";

export type DreAccount = { id: string; code: string; name: string; dreGroup: DreGroup; nature: AccountNature };
export type DreEntry = {
  accountId: string;
  amountCents: number;
  competenceDate: string;
  settlementDate: string | null;
  status: EntryStatus;
};

export type DreInput = {
  /** `YYYY-MM`. */
  month: string;
  basis: DreBasis;
  accounts: readonly DreAccount[];
  entries: readonly DreEntry[];
  /** Estoque ao fechar o mês anterior (nulo = não informado). */
  openingStockCents?: number | null;
  /** Estoque ao fechar este mês (nulo = inventário não informado: CMV = compras). */
  closingStockCents?: number | null;
  /** Data de corte do caixa (`YYYY-MM-DD`); lançamento com liquidação futura não conta. */
  asOf?: string;
};

export type DreAccountLine = { accountId: string; code: string; name: string; totalCents: number; pctOfNetRevenue: number };
export type DreGroupDetail = { group: DreGroup; totalCents: number; pctOfNetRevenue: number; accounts: DreAccountLine[] };

export type DreLines = {
  grossRevenueCents: number;
  deductionsCents: number;
  netRevenueCents: number;
  cmvCents: number;
  grossProfitCents: number;
  grossMarginPct: number;
  variableExpensesCents: number;
  contributionMarginCents: number;
  contributionMarginPct: number;
  fixedExpensesCents: number;
  operatingResultCents: number;
  operatingMarginPct: number;
  /** Resultado líquido das movimentações não operacionais (positivo = entrada). */
  nonOperationalCents: number;
  netResultCents: number;
  netMarginPct: number;
};

export type DreCmv = {
  purchasesCents: number;
  openingStockCents: number;
  closingStockCents: number | null;
  inventoryApplied: boolean;
  openingAssumedZero: boolean;
};

export type Dre = { month: string; basis: DreBasis; lines: DreLines; groups: DreGroupDetail[]; cmv: DreCmv };

const pct = (value: number, base: number): number => (base > 0 ? Math.round((value / base) * 10_000) / 100 : 0);

/** Variação percentual `current` × `previous`; nulo quando a base é zero. */
export function deltaPct(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / Math.abs(previous)) * 10_000) / 100;
}

function inScope(entry: DreEntry, input: DreInput): boolean {
  if (entry.status === "CANCELLED") return false;
  if (input.basis === "COMPETENCE") return entry.competenceDate.startsWith(input.month);
  if (!entry.settlementDate || !entry.settlementDate.startsWith(input.month)) return false;
  return input.asOf ? entry.settlementDate <= input.asOf : true;
}

export function calculateDre(input: DreInput): Dre {
  const byId = new Map(input.accounts.map((a) => [a.id, a]));
  const totals = new Map<string, number>(); // accountId -> total com sinal do grupo
  const resultTotals = new Map<DreGroup, number>(); // efeito no resultado (para NON_OPERATIONAL)

  for (const entry of input.entries) {
    if (!inScope(entry, input)) continue;
    const account = byId.get(entry.accountId);
    if (!account) continue;
    totals.set(account.id, (totals.get(account.id) ?? 0) + entry.amountCents * groupSign(account.dreGroup, account.nature));
    resultTotals.set(account.dreGroup, (resultTotals.get(account.dreGroup) ?? 0) + entry.amountCents * resultSign(account.nature));
  }

  const groupTotal = (group: DreGroup) =>
    input.accounts.filter((a) => a.dreGroup === group).reduce((sum, a) => sum + (totals.get(a.id) ?? 0), 0);

  const grossRevenueCents = groupTotal("GROSS_REVENUE");
  const deductionsCents = groupTotal("DEDUCTIONS_TAXES");
  const netRevenueCents = grossRevenueCents - deductionsCents;

  const purchasesCents = groupTotal("CMV");
  const inventoryApplied = input.basis === "COMPETENCE" && input.closingStockCents != null;
  const openingStockCents = inventoryApplied ? (input.openingStockCents ?? 0) : 0;
  const cmvCents = inventoryApplied
    ? Math.max(0, openingStockCents + purchasesCents - (input.closingStockCents ?? 0))
    : purchasesCents;

  const grossProfitCents = netRevenueCents - cmvCents;
  const variableExpensesCents = groupTotal("VARIABLE_EXPENSES");
  const contributionMarginCents = grossProfitCents - variableExpensesCents;
  const fixedExpensesCents = groupTotal("FIXED_EXPENSES");
  const operatingResultCents = contributionMarginCents - fixedExpensesCents;
  const nonOperationalCents = resultTotals.get("NON_OPERATIONAL") ?? 0;
  const netResultCents = operatingResultCents + nonOperationalCents;

  // Contas transitórias (taxa de serviço a repassar) existem no razão e na conciliação, mas nunca aparecem na DRE.
  const groups: DreGroupDetail[] = DRE_GROUPS.filter((g) => g !== "PASS_THROUGH").map((group) => {
    const lines = input.accounts
      .filter((a) => a.dreGroup === group && totals.has(a.id))
      .sort((a, b) => a.code.localeCompare(b.code, "pt-BR", { numeric: true }))
      .map((a) => ({
        accountId: a.id,
        code: a.code,
        name: a.name,
        totalCents: totals.get(a.id) ?? 0,
        pctOfNetRevenue: pct(totals.get(a.id) ?? 0, netRevenueCents),
      }));
    // Não operacional mostra o efeito no resultado (aporte positivo, retirada negativa).
    const totalCents = group === "NON_OPERATIONAL" ? nonOperationalCents : group === "CMV" ? cmvCents : groupTotal(group);
    return { group, totalCents, pctOfNetRevenue: pct(totalCents, netRevenueCents), accounts: lines };
  });

  return {
    month: input.month,
    basis: input.basis,
    groups,
    cmv: {
      purchasesCents,
      openingStockCents,
      closingStockCents: inventoryApplied ? (input.closingStockCents ?? null) : null,
      inventoryApplied,
      openingAssumedZero: inventoryApplied && input.openingStockCents == null,
    },
    lines: {
      grossRevenueCents,
      deductionsCents,
      netRevenueCents,
      cmvCents,
      grossProfitCents,
      grossMarginPct: pct(grossProfitCents, netRevenueCents),
      variableExpensesCents,
      contributionMarginCents,
      contributionMarginPct: pct(contributionMarginCents, netRevenueCents),
      fixedExpensesCents,
      operatingResultCents,
      operatingMarginPct: pct(operatingResultCents, netRevenueCents),
      nonOperationalCents,
      netResultCents,
      netMarginPct: pct(netResultCents, netRevenueCents),
    },
  };
}
