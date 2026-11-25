import { describe, expect, it } from "vitest";

import { buildAccountantCsv, csvCell, reaisCsv, type LedgerExportRow } from "./accountant-export";
import { calculateDre } from "./calculate-dre";
import { DEFAULT_CHART_OF_ACCOUNTS } from "./chart-of-accounts";

const accounts = DEFAULT_CHART_OF_ACCOUNTS.map((a) => ({ ...a, id: a.code }));
const dre = calculateDre({
  month: "2026-05",
  basis: "COMPETENCE",
  accounts,
  entries: [
    { accountId: "1.01", amountCents: 100_000, competenceDate: "2026-05-02", settlementDate: "2026-05-02", status: "SETTLED" },
    { accountId: "5.01", amountCents: 20_000, competenceDate: "2026-05-05", settlementDate: null, status: "PENDING" },
  ],
});
const ledger: LedgerExportRow[] = [
  { competenceDate: "2026-05-02", settlementDate: "2026-05-02", accountCode: "1.01", accountName: "Receita de Vendas Delivery", nature: "CREDIT", description: "Pedido #1", paymentMethod: "PIX", amountCents: 100_000, status: "SETTLED" },
  { competenceDate: "2026-05-05", settlementDate: null, accountCode: "5.01", accountName: "Aluguel", nature: "DEBIT", description: '=HYPERLINK("x")', paymentMethod: null, amountCents: 20_000, status: "PENDING" },
];

describe("csvCell / reaisCsv", () => {
  it("neutraliza fórmulas e escapa separador e aspas", () => {
    expect(csvCell("=1+1")).toBe("'=1+1");
    expect(csvCell("a;b")).toBe('"a;b"');
    expect(csvCell('diz "oi"')).toBe('"diz ""oi"""');
  });
  it("não mexe em números negativos (valor numérico)", () => {
    expect(csvCell(-5)).toBe("-5");
  });
  it("centavos viram reais com vírgula", () => {
    expect(reaisCsv(12_345)).toBe("123,45");
    expect(reaisCsv(-700)).toBe("-7,00");
  });
});

describe("buildAccountantCsv", () => {
  const csv = buildAccountantCsv({ dre, ledger, tenantName: "Passaporte Burguer" });
  const rows = csv.replace(/^﻿/, "").split("\r\n");

  it("começa com BOM para o Excel", () => {
    expect(csv.charCodeAt(0)).toBe(0xfeff);
  });
  it("tem o cabeçalho e a DRE do mês", () => {
    expect(rows[0]).toBe("DRE Gerencial;Passaporte Burguer;05/2026;Regime de Competência");
    expect(rows).toContain("(+) Receita Operacional Bruta;1000,00;100,00");
    expect(rows).toContain("(=) Lucro / Prejuízo Líquido;800,00;80,00");
  });
  it("traz o razão com data BR, código, método e valor com sinal", () => {
    expect(rows).toContain("02/05/2026;02/05/2026;1.01;Receita de Vendas Delivery;Pedido #1;PIX;Crédito;1000,00;1000,00;Liquidado");
    expect(rows.some((r) => r.startsWith('05/05/2026;;5.01;Aluguel;"\'=HYPERLINK') && r.endsWith("Débito;200,00;-200,00;Pendente"))).toBe(true);
  });
});
