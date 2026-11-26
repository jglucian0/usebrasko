import { describe, expect, it } from "vitest";

import { DEFAULT_CHART_OF_ACCOUNTS } from "./chart-of-accounts";
import { calculateDre, deltaPct, type DreAccount, type DreEntry } from "./calculate-dre";

const accounts: DreAccount[] = DEFAULT_CHART_OF_ACCOUNTS.map((a) => ({ ...a, id: `acc-${a.code}` }));
const e = (
  code: string,
  amountCents: number,
  competenceDate: string,
  settlementDate: string | null = competenceDate,
  status: DreEntry["status"] = "SETTLED",
): DreEntry => ({ accountId: `acc-${code}`, amountCents, competenceDate, settlementDate, status });

const MONTH = "2026-05";

/** Cenário redondo: facilita conferir cada linha da DRE à mão. */
const entries: DreEntry[] = [
  e("1.01", 100_000, "2026-05-05"),
  e("1.03", 10_000, "2026-05-05"),
  e("2.01", 5_000, "2026-05-06"),
  e("2.02", 5_000, "2026-05-05"),
  e("2.03", 4_000, "2026-05-05"),
  e("3.01", 30_000, "2026-05-07"),
  e("3.02", 5_000, "2026-05-07"),
  e("4.01", 3_000, "2026-05-05"),
  e("4.02", 7_000, "2026-05-05"),
  e("5.01", 10_000, "2026-05-01"),
  e("5.04", 15_000, "2026-05-10"),
  e("6.01", 4_000, "2026-05-15"),
];

describe("calculateDre — competência", () => {
  const dre = calculateDre({ month: MONTH, basis: "COMPETENCE", accounts, entries });

  it("monta a cascata completa", () => {
    expect(dre.lines).toMatchObject({
      grossRevenueCents: 110_000,
      deductionsCents: 14_000,
      netRevenueCents: 96_000,
      cmvCents: 35_000,
      grossProfitCents: 61_000,
      variableExpensesCents: 10_000,
      contributionMarginCents: 51_000,
      fixedExpensesCents: 25_000,
      operatingResultCents: 26_000,
      nonOperationalCents: -4_000,
      netResultCents: 22_000,
    });
  });

  it("calcula margens sobre a receita líquida", () => {
    expect(dre.lines.grossMarginPct).toBeCloseTo(63.54, 2);
    expect(dre.lines.contributionMarginPct).toBeCloseTo(53.13, 2);
    expect(dre.lines.netMarginPct).toBeCloseTo(22.92, 2);
  });

  it("detalha conta a conta com % sobre a receita líquida", () => {
    const fixed = dre.groups.find((g) => g.group === "FIXED_EXPENSES")!;
    expect(fixed.totalCents).toBe(25_000);
    expect(fixed.pctOfNetRevenue).toBeCloseTo(26.04, 2);
    const rent = fixed.accounts.find((a) => a.code === "5.01")!;
    expect(rent.totalCents).toBe(10_000);
    expect(rent.pctOfNetRevenue).toBeCloseTo(10.42, 2);
  });

  it("lista só contas com movimento por padrão, mas mantém todos os grupos", () => {
    expect(dre.groups.map((g) => g.group)).toHaveLength(6);
    const fixed = dre.groups.find((g) => g.group === "FIXED_EXPENSES")!;
    expect(fixed.accounts.map((a) => a.code)).toEqual(["5.01", "5.04"]);
  });

  it("ignora lançamentos de outros meses e cancelados", () => {
    const dre2 = calculateDre({
      month: MONTH,
      basis: "COMPETENCE",
      accounts,
      entries: [...entries, e("1.01", 999_999, "2026-04-30"), e("1.01", 999_999, "2026-06-01"), e("1.01", 50_000, "2026-05-09", null, "CANCELLED")],
    });
    expect(dre2.lines.grossRevenueCents).toBe(110_000);
  });

  it("competência inclui o que ainda não caiu no caixa", () => {
    const dre2 = calculateDre({ month: MONTH, basis: "COMPETENCE", accounts, entries: [e("1.01", 8_000, "2026-05-10", "2026-06-09", "PENDING")] });
    expect(dre2.lines.grossRevenueCents).toBe(8_000);
  });
});

describe("calculateDre — caixa", () => {
  it("usa a data de liquidação, não a do fato gerador", () => {
    const list = [
      e("1.01", 10_000, "2026-04-20", "2026-05-02"), // vendido em abril, recebido em maio
      e("1.01", 20_000, "2026-05-20", "2026-06-19", "PENDING"), // vendido em maio, recebe em junho
      e("1.01", 7_000, "2026-05-21", null, "PENDING"), // sem data de caixa
    ];
    const cash = calculateDre({ month: MONTH, basis: "CASH", accounts, entries: list, asOf: "2026-05-31" });
    expect(cash.lines.grossRevenueCents).toBe(10_000);
    const comp = calculateDre({ month: MONTH, basis: "COMPETENCE", accounts, entries: list });
    expect(comp.lines.grossRevenueCents).toBe(27_000);
  });

  it("não conta como caixa o que tem data futura (asOf)", () => {
    const list = [e("1.01", 10_000, "2026-05-02", "2026-05-25", "PENDING")];
    expect(calculateDre({ month: MONTH, basis: "CASH", accounts, entries: list, asOf: "2026-05-20" }).lines.grossRevenueCents).toBe(0);
    expect(calculateDre({ month: MONTH, basis: "CASH", accounts, entries: list, asOf: "2026-05-25" }).lines.grossRevenueCents).toBe(10_000);
  });

  it("caixa ignora o inventário (só compras pagas)", () => {
    const dre = calculateDre({
      month: MONTH,
      basis: "CASH",
      accounts,
      entries: [e("3.01", 30_000, "2026-05-07")],
      openingStockCents: 10_000,
      closingStockCents: 15_000,
      asOf: "2026-05-31",
    });
    expect(dre.lines.cmvCents).toBe(30_000);
    expect(dre.cmv.inventoryApplied).toBe(false);
  });
});

describe("CMV com inventário", () => {
  const purchases = [e("3.01", 30_000, "2026-05-07"), e("3.02", 5_000, "2026-05-07")];

  it("sem inventário: CMV = compras do período", () => {
    const dre = calculateDre({ month: MONTH, basis: "COMPETENCE", accounts, entries: purchases });
    expect(dre.lines.cmvCents).toBe(35_000);
    expect(dre.cmv).toMatchObject({ purchasesCents: 35_000, inventoryApplied: false });
  });

  it("CMV = estoque inicial + compras - estoque final", () => {
    const dre = calculateDre({ month: MONTH, basis: "COMPETENCE", accounts, entries: purchases, openingStockCents: 12_000, closingStockCents: 9_000 });
    expect(dre.lines.cmvCents).toBe(12_000 + 35_000 - 9_000);
    expect(dre.cmv).toMatchObject({ openingStockCents: 12_000, closingStockCents: 9_000, inventoryApplied: true });
  });

  it("estoque final maior que inicial + compras reduz o CMV (nunca negativo)", () => {
    const dre = calculateDre({ month: MONTH, basis: "COMPETENCE", accounts, entries: purchases, openingStockCents: 0, closingStockCents: 99_000 });
    expect(dre.lines.cmvCents).toBe(0);
  });

  it("só estoque final informado: abertura assumida como zero", () => {
    const dre = calculateDre({ month: MONTH, basis: "COMPETENCE", accounts, entries: purchases, openingStockCents: null, closingStockCents: 5_000 });
    expect(dre.lines.cmvCents).toBe(30_000);
    expect(dre.cmv.openingAssumedZero).toBe(true);
  });

  it("estoque final não informado: ignora o inicial", () => {
    const dre = calculateDre({ month: MONTH, basis: "COMPETENCE", accounts, entries: purchases, openingStockCents: 12_000, closingStockCents: null });
    expect(dre.lines.cmvCents).toBe(35_000);
  });

  it("o inventário alimenta lucro bruto e resultado", () => {
    const dre = calculateDre({
      month: MONTH,
      basis: "COMPETENCE",
      accounts,
      entries: [e("1.01", 100_000, "2026-05-05"), ...purchases],
      openingStockCents: 10_000,
      closingStockCents: 20_000,
    });
    expect(dre.lines.cmvCents).toBe(25_000);
    expect(dre.lines.grossProfitCents).toBe(75_000);
    expect(dre.lines.netResultCents).toBe(75_000);
  });
});

describe("natureza e casos de borda", () => {
  it("conta de natureza oposta dentro do grupo reduz o total (estorno de despesa)", () => {
    const custom: DreAccount[] = [...accounts, { id: "acc-5.99", code: "5.99", name: "Reembolso de despesa", dreGroup: "FIXED_EXPENSES", nature: "CREDIT" }];
    const dre = calculateDre({ month: MONTH, basis: "COMPETENCE", accounts: custom, entries: [e("5.01", 10_000, "2026-05-01"), e("5.99", 2_500, "2026-05-02")] });
    expect(dre.lines.fixedExpensesCents).toBe(7_500);
  });

  it("não operacional crédito (aporte) soma ao resultado", () => {
    const custom: DreAccount[] = [...accounts, { id: "acc-6.02", code: "6.02", name: "Aporte", dreGroup: "NON_OPERATIONAL", nature: "CREDIT" }];
    const dre = calculateDre({ month: MONTH, basis: "COMPETENCE", accounts: custom, entries: [e("6.02", 5_000, "2026-05-02"), e("6.01", 1_000, "2026-05-03")] });
    expect(dre.lines.nonOperationalCents).toBe(4_000);
    expect(dre.lines.netResultCents).toBe(4_000);
  });

  it("sem receita líquida as porcentagens são zero (sem NaN/Infinity)", () => {
    const dre = calculateDre({ month: MONTH, basis: "COMPETENCE", accounts, entries: [e("5.01", 10_000, "2026-05-01")] });
    expect(dre.lines.netRevenueCents).toBe(0);
    expect(dre.lines.grossMarginPct).toBe(0);
    expect(dre.lines.netMarginPct).toBe(0);
    expect(dre.groups.find((g) => g.group === "FIXED_EXPENSES")!.pctOfNetRevenue).toBe(0);
    expect(dre.lines.netResultCents).toBe(-10_000);
  });

  it("lançamento de conta desconhecida é ignorado", () => {
    const dre = calculateDre({ month: MONTH, basis: "COMPETENCE", accounts, entries: [{ accountId: "fantasma", amountCents: 9_999, competenceDate: "2026-05-01", settlementDate: null, status: "SETTLED" }] });
    expect(dre.lines.grossRevenueCents).toBe(0);
  });

  it("devolve o rótulo e o mês", () => {
    const dre = calculateDre({ month: MONTH, basis: "CASH", accounts, entries: [], asOf: "2026-05-31" });
    expect(dre).toMatchObject({ month: MONTH, basis: "CASH" });
  });
});

describe("deltaPct", () => {
  it("variação percentual entre meses", () => {
    expect(deltaPct(120, 100)).toBe(20);
    expect(deltaPct(80, 100)).toBe(-20);
  });
  it("base zero: sem variação calculável", () => {
    expect(deltaPct(10, 0)).toBeNull();
    expect(deltaPct(0, 0)).toBeNull();
  });
  it("base negativa usa o módulo (prejuízo que diminui = melhora)", () => {
    expect(deltaPct(-50, -100)).toBe(50);
  });
});

describe("contas transitórias (taxa de serviço a repassar) ficam fora da DRE", () => {
  it("entrada 7.01 e saída 7.02 não mexem em receita, custo nem resultado", () => {
    const base = calculateDre({ month: MONTH, basis: "COMPETENCE", accounts, entries });
    const withFee = calculateDre({
      month: MONTH,
      basis: "COMPETENCE",
      accounts,
      entries: [...entries, e("7.01", 20_000, "2026-05-08"), e("7.02", 8_000, "2026-05-09")],
    });
    expect(withFee.lines).toEqual(base.lines);
    expect(withFee.groups.map((g) => g.group)).not.toContain("PASS_THROUGH");
    expect(withFee.lines.grossRevenueCents).toBe(base.lines.grossRevenueCents);
  });
});
