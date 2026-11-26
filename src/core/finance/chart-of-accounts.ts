/**
 * Plano de contas gerencial (food service). Regra pura: sem Next/Drizzle.
 * Valores sempre em centavos inteiros e POSITIVOS; o efeito no resultado vem da natureza da conta.
 */

export const DRE_GROUPS = [
  "GROSS_REVENUE",
  "DEDUCTIONS_TAXES",
  "CMV",
  "VARIABLE_EXPENSES",
  "FIXED_EXPENSES",
  "NON_OPERATIONAL",
  /** Conta transitória: dinheiro que passa pela loja mas não é dela (ex.: taxa de serviço dos garçons). Fica FORA da DRE. */
  "PASS_THROUGH",
] as const;
export type DreGroup = (typeof DRE_GROUPS)[number];

export const ACCOUNT_NATURES = ["CREDIT", "DEBIT"] as const;
export type AccountNature = (typeof ACCOUNT_NATURES)[number];

export const ENTRY_STATUSES = ["PENDING", "SETTLED", "CANCELLED"] as const;
export type EntryStatus = (typeof ENTRY_STATUSES)[number];

export const FINANCE_PAYMENT_METHODS = ["PIX", "CREDIT_CARD", "DEBIT_CARD", "CASH", "BOLETO", "TRANSFER"] as const;
export type FinancePaymentMethod = (typeof FINANCE_PAYMENT_METHODS)[number];

export const ENTRY_SOURCE_TYPES = [
  "ORDER",
  "ORDER_REFUND",
  "PAYMENT_FEE",
  "MOTOBOY_SETTLEMENT",
  "WAITER_SETTLEMENT",
  "SERVICE_FEE",
  "SERVICE_FEE_PAYOUT",
  "PURCHASE_MANUAL",
  "NFE_XML",
  "RECEIPT",
  "EXPENSE_MANUAL",
  "CASH_DRAWER",
  "BANK_STATEMENT",
] as const;
export type EntrySourceType = (typeof ENTRY_SOURCE_TYPES)[number];

export const DRE_GROUP_LABELS: Record<DreGroup, string> = {
  GROSS_REVENUE: "Receita Operacional Bruta",
  DEDUCTIONS_TAXES: "Deduções e Impostos",
  CMV: "CMV",
  VARIABLE_EXPENSES: "Despesas Variáveis",
  FIXED_EXPENSES: "Despesas Fixas",
  NON_OPERATIONAL: "Movimentações Não Operacionais",
  PASS_THROUGH: "Contas transitórias (fora da DRE)",
};

/** Natureza esperada de cada grupo: conta de natureza oposta dentro do grupo reduz o total (ex.: estorno de despesa). */
export const GROUP_NATURE: Record<DreGroup, AccountNature> = {
  GROSS_REVENUE: "CREDIT",
  DEDUCTIONS_TAXES: "DEBIT",
  CMV: "DEBIT",
  VARIABLE_EXPENSES: "DEBIT",
  FIXED_EXPENSES: "DEBIT",
  NON_OPERATIONAL: "DEBIT",
  PASS_THROUGH: "CREDIT",
};

export type DefaultAccount = { code: string; name: string; dreGroup: DreGroup; nature: AccountNature };

/** Códigos usados pelos lançamentos automáticos (não renomear: a automação procura por eles). */
export const SYSTEM_CODES = {
  SALES_DELIVERY: "1.01",
  SALES_COUNTER: "1.02",
  DELIVERY_FEES: "1.03",
  REFUNDS: "2.01",
  DISCOUNTS: "2.02",
  SALES_TAX: "2.03",
  CMV_SUPPLIES: "3.01",
  CMV_PACKAGING: "3.02",
  PAYMENT_FEES: "4.01",
  COURIER_PAYOUT: "4.02",
  WAITER_COMMISSION: "4.04",
  SERVICE_FEE_IN: "7.01",
  SERVICE_FEE_OUT: "7.02",
} as const;

export const DEFAULT_CHART_OF_ACCOUNTS: readonly DefaultAccount[] = [
  { code: "1.01", name: "Receita de Vendas Delivery", dreGroup: "GROSS_REVENUE", nature: "CREDIT" },
  { code: "1.02", name: "Receita de Vendas Balcão / PDV", dreGroup: "GROSS_REVENUE", nature: "CREDIT" },
  { code: "1.03", name: "Taxas de Entrega Cobradas", dreGroup: "GROSS_REVENUE", nature: "CREDIT" },
  { code: "2.01", name: "Cancelamentos e Estornos", dreGroup: "DEDUCTIONS_TAXES", nature: "DEBIT" },
  { code: "2.02", name: "Cupons e Descontos Concedidos", dreGroup: "DEDUCTIONS_TAXES", nature: "DEBIT" },
  { code: "2.03", name: "Impostos sobre Vendas (DAS / IBS / CBS)", dreGroup: "DEDUCTIONS_TAXES", nature: "DEBIT" },
  { code: "3.01", name: "CMV — Compra de Insumos e Mercadorias", dreGroup: "CMV", nature: "DEBIT" },
  { code: "3.02", name: "CMV — Embalagens e Descartáveis", dreGroup: "CMV", nature: "DEBIT" },
  { code: "4.01", name: "Taxas de Meio de Pagamento (PIX / Cartão)", dreGroup: "VARIABLE_EXPENSES", nature: "DEBIT" },
  { code: "4.02", name: "Repasse de Entregadores (Motoboys)", dreGroup: "VARIABLE_EXPENSES", nature: "DEBIT" },
  { code: "4.03", name: "Comissões de Marketplaces", dreGroup: "VARIABLE_EXPENSES", nature: "DEBIT" },
  { code: "4.04", name: "Comissões de Garçons", dreGroup: "VARIABLE_EXPENSES", nature: "DEBIT" },
  { code: "5.01", name: "Aluguel, Condomínio e IPTU", dreGroup: "FIXED_EXPENSES", nature: "DEBIT" },
  { code: "5.02", name: "Energia, Água e Gás", dreGroup: "FIXED_EXPENSES", nature: "DEBIT" },
  { code: "5.03", name: "Internet, Sistemas e Telefonia", dreGroup: "FIXED_EXPENSES", nature: "DEBIT" },
  { code: "5.04", name: "Folha de Pagamento e Diárias Extras", dreGroup: "FIXED_EXPENSES", nature: "DEBIT" },
  { code: "5.05", name: "Marketing e Tráfego Pago", dreGroup: "FIXED_EXPENSES", nature: "DEBIT" },
  { code: "5.06", name: "Manutenção e Outras Despesas Fixas", dreGroup: "FIXED_EXPENSES", nature: "DEBIT" },
  { code: "6.01", name: "Aportes / Retiradas de Sócios (Pró-labore)", dreGroup: "NON_OPERATIONAL", nature: "DEBIT" },
  { code: "7.01", name: "Taxa de Serviço a Repassar (transitória)", dreGroup: "PASS_THROUGH", nature: "CREDIT" },
  { code: "7.02", name: "Repasse da Taxa de Serviço aos Garçons (transitória)", dreGroup: "PASS_THROUGH", nature: "DEBIT" },
];

/** Sinal do lançamento dentro do seu grupo: +1 quando a natureza da conta é a do grupo, -1 quando é oposta. */
export function groupSign(dreGroup: DreGroup, nature: AccountNature): 1 | -1 {
  return GROUP_NATURE[dreGroup] === nature ? 1 : -1;
}

/** Efeito do lançamento no resultado: crédito soma, débito subtrai. */
export function resultSign(nature: AccountNature): 1 | -1 {
  return nature === "CREDIT" ? 1 : -1;
}

/** Mês de referência `YYYY-MM` válido. */
export const MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;
/** Data `YYYY-MM-DD` válida (confere o calendário, não só o formato). */
export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Mês anterior em `YYYY-MM`. */
export function previousMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}
