/**
 * Exportação para o contador: CSV (separador ";", UTF-8 com BOM, abre direto no Excel) com duas visões:
 * resumo da DRE do mês e livro-razão analítico. Regra pura.
 */
import { DRE_GROUP_LABELS, resultSign, type AccountNature, type EntryStatus } from "./chart-of-accounts";
import type { Dre } from "./calculate-dre";

export type LedgerExportRow = {
  competenceDate: string;
  settlementDate: string | null;
  accountCode: string;
  accountName: string;
  nature: AccountNature;
  description: string;
  paymentMethod: string | null;
  amountCents: number;
  status: EntryStatus;
};

const METHOD_LABELS: Record<string, string> = {
  PIX: "PIX",
  CREDIT_CARD: "Cartão de crédito",
  DEBIT_CARD: "Cartão de débito",
  CASH: "Dinheiro",
  BOLETO: "Boleto",
  TRANSFER: "Transferência",
};
const STATUS_LABELS: Record<EntryStatus, string> = { PENDING: "Pendente", SETTLED: "Liquidado", CANCELLED: "Cancelado" };

/** Escapa para CSV e neutraliza injeção de fórmula no Excel (=, +, -, @). */
export function csvCell(value: string | number): string {
  let text = String(value);
  // Número formatado ("-200,00") não é fórmula: não pode ganhar apóstrofo, senão vira texto no Excel.
  const isNumeric = typeof value === "number" || /^-?\d+(,\d+)?$/.test(text);
  if (!isNumeric && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[;"\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Centavos -> "1234,56" (sem milhar, vírgula decimal). */
export const reaisCsv = (cents: number): string => (cents / 100).toFixed(2).replace(".", ",");
const pctCsv = (value: number): string => value.toFixed(2).replace(".", ",");
const brDate = (iso: string | null): string => (iso ? iso.split("-").reverse().join("/") : "");

export function buildAccountantCsv(input: { dre: Dre; ledger: readonly LedgerExportRow[]; tenantName: string }): string {
  const { dre, ledger } = input;
  const l = dre.lines;
  const basisLabel = dre.basis === "COMPETENCE" ? "Competência" : "Caixa";
  const [year, month] = dre.month.split("-");

  const summary: (string | number)[][] = [
    ["DRE Gerencial", input.tenantName, `${month}/${year}`, `Regime de ${basisLabel}`],
    [],
    ["Linha", "Valor (R$)", "% sobre Receita Líquida"],
  ];
  const line = (label: string, cents: number, pctValue?: number) =>
    summary.push([label, reaisCsv(cents), pctValue === undefined ? "" : pctCsv(pctValue)]);
  const share = (cents: number) => (l.netRevenueCents > 0 ? (cents / l.netRevenueCents) * 100 : 0);

  line("(+) Receita Operacional Bruta", l.grossRevenueCents, share(l.grossRevenueCents));
  line("(-) Deduções e Impostos", -l.deductionsCents, share(l.deductionsCents));
  line("(=) Receita Operacional Líquida", l.netRevenueCents, 100);
  line("(-) CMV", -l.cmvCents, share(l.cmvCents));
  line("(=) Lucro Bruto", l.grossProfitCents, l.grossMarginPct);
  line("(-) Despesas Variáveis", -l.variableExpensesCents, share(l.variableExpensesCents));
  line("(=) Margem de Contribuição", l.contributionMarginCents, l.contributionMarginPct);
  line("(-) Despesas Fixas", -l.fixedExpensesCents, share(l.fixedExpensesCents));
  line("(=) Resultado Operacional (EBITDA Gerencial)", l.operatingResultCents, l.operatingMarginPct);
  line("(+/-) Movimentações Não Operacionais", l.nonOperationalCents, share(l.nonOperationalCents));
  line("(=) Lucro / Prejuízo Líquido", l.netResultCents, l.netMarginPct);
  if (dre.cmv.inventoryApplied) {
    summary.push([], [
      "CMV = Estoque inicial + Compras - Estoque final",
      `${reaisCsv(dre.cmv.openingStockCents)} + ${reaisCsv(dre.cmv.purchasesCents)} - ${reaisCsv(dre.cmv.closingStockCents ?? 0)}`,
    ]);
  }

  summary.push([], ["Detalhe por conta"], ["Grupo", "Código", "Conta", "Valor (R$)", "% sobre Receita Líquida"]);
  for (const group of dre.groups) {
    for (const account of group.accounts) {
      summary.push([
        DRE_GROUP_LABELS[group.group],
        account.code,
        account.name,
        reaisCsv(account.totalCents),
        pctCsv(account.pctOfNetRevenue),
      ]);
    }
  }

  const ledgerRows: (string | number)[][] = [
    [],
    ["Livro-razão analítico"],
    ["Data competência", "Data caixa", "Código contábil", "Conta", "Descrição", "Método", "Natureza", "Valor (R$)", "Valor com sinal (R$)", "Status"],
    ...ledger.map((row) => [
      brDate(row.competenceDate),
      brDate(row.settlementDate),
      row.accountCode,
      row.accountName,
      row.description,
      row.paymentMethod ? (METHOD_LABELS[row.paymentMethod] ?? row.paymentMethod) : "",
      row.nature === "CREDIT" ? "Crédito" : "Débito",
      reaisCsv(row.amountCents),
      reaisCsv(row.amountCents * resultSign(row.nature)),
      STATUS_LABELS[row.status],
    ]),
  ];

  return "﻿" + [...summary, ...ledgerRows].map((r) => r.map(csvCell).join(";")).join("\r\n");
}
