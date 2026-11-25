import { ChevronRight, TrendingDown, TrendingUp } from "lucide-react";

import { deltaPct, type Dre, type DreGroupDetail } from "@/core/finance/calculate-dre";
import { DRE_GROUP_LABELS, type DreGroup } from "@/core/finance/chart-of-accounts";
import { cn, formatCents } from "@/lib/utils";

const COLS = "grid grid-cols-[minmax(0,1fr)_7rem_4.5rem] items-center gap-x-3 sm:grid-cols-[minmax(0,1fr)_7.5rem_5rem_7.5rem_5rem]";

const pctText = (value: number) => `${value.toFixed(1).replace(".", ",")}%`;

function Delta({ current, previous, inverse }: { current: number; previous: number; inverse?: boolean }) {
  const d = deltaPct(current, previous);
  if (d === null) return <span className="text-slate-300">—</span>;
  if (Math.abs(d) < 0.05) return <span className="text-slate-400">0%</span>;
  const up = d > 0;
  const good = inverse ? !up : up;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <span className={cn("inline-flex items-center justify-end gap-0.5 font-semibold", good ? "text-emerald-700" : "text-rose-700")}>
      <Icon className="h-3 w-3" />
      {up ? "+" : ""}
      {d.toFixed(0)}%
    </span>
  );
}

type Row = {
  label: string;
  cents: number;
  pct: number;
  prevCents: number;
  /** Subtotal (=): destacado e sem detalhe. */
  total?: boolean;
  /** Linha de custo: aumento é ruim. */
  inverse?: boolean;
  group?: DreGroupDetail;
  prevGroup?: DreGroupDetail;
  /** Valor exibido com sinal de dedução. */
  negative?: boolean;
  note?: string;
};

function Values({ row }: { row: Row }) {
  const shown = row.negative ? -row.cents : row.cents;
  return (
    <>
      <span className={cn("text-right tabular-nums", row.total && "font-extrabold", shown < 0 && !row.total && "text-slate-700", row.total && shown < 0 && "text-rose-700")}>
        {formatCents(shown)}
      </span>
      <span className="text-right tabular-nums text-slate-500">{pctText(row.pct)}</span>
      <span className="hidden text-right tabular-nums text-slate-500 sm:block">{formatCents(row.negative ? -row.prevCents : row.prevCents)}</span>
      <span className="hidden text-right text-xs sm:block">
        <Delta current={row.cents} previous={row.prevCents} inverse={row.inverse} />
      </span>
    </>
  );
}

function RowView({ row }: { row: Row }) {
  const accounts = row.group?.accounts ?? [];
  if (row.total || accounts.length === 0) {
    return (
      <div className={cn(COLS, "px-4 py-2.5 text-sm", row.total ? "border-y border-slate-200 bg-slate-50 font-extrabold" : "border-b border-slate-100")}>
        <span className={cn("min-w-0 truncate", !row.total && "pl-5")}>
          {row.label}
          {row.note ? <span className="ml-2 text-xs font-normal text-slate-400">{row.note}</span> : null}
        </span>
        <Values row={row} />
      </div>
    );
  }
  const prevByAccount = new Map((row.prevGroup?.accounts ?? []).map((a) => [a.accountId, a.totalCents]));
  return (
    <details className="group border-b border-slate-100">
      <summary className={cn(COLS, "cursor-pointer list-none px-4 py-2.5 text-sm font-semibold [&::-webkit-details-marker]:hidden")}>
        <span className="flex min-w-0 items-center gap-1.5">
          <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 transition group-open:rotate-90" />
          <span className="truncate">{row.label}</span>
          {row.note ? <span className="ml-1 text-xs font-normal text-slate-400">{row.note}</span> : null}
        </span>
        <Values row={row} />
      </summary>
      <div className="bg-slate-50/50 pb-1">
        {accounts.map((a) => {
          const prev = prevByAccount.get(a.accountId) ?? 0;
          return (
            <div key={a.accountId} className={cn(COLS, "px-4 py-1.5 text-[13px] text-slate-600")}>
              <span className="min-w-0 truncate pl-7">
                <span className="mr-2 tabular-nums text-slate-400">{a.code}</span>
                {a.name}
              </span>
              <span className="text-right tabular-nums">{formatCents(row.negative ? -a.totalCents : a.totalCents)}</span>
              <span className="text-right tabular-nums text-slate-400">{pctText(a.pctOfNetRevenue)}</span>
              <span className="hidden text-right tabular-nums text-slate-400 sm:block">{formatCents(row.negative ? -prev : prev)}</span>
              <span className="hidden text-right text-xs sm:block">
                <Delta current={a.totalCents} previous={prev} inverse={row.inverse} />
              </span>
            </div>
          );
        })}
      </div>
    </details>
  );
}

export function DreView({ dre, previous }: { dre: Dre; previous: Dre }) {
  const l = dre.lines;
  const p = previous.lines;
  const group = (d: Dre, g: DreGroup) => d.groups.find((x) => x.group === g);
  const pct = (cents: number) => (l.netRevenueCents > 0 ? Math.round((cents / l.netRevenueCents) * 1000) / 10 : 0);

  const cmvNote = dre.cmv.inventoryApplied
    ? `estoque inicial ${formatCents(dre.cmv.openingStockCents)} + compras ${formatCents(dre.cmv.purchasesCents)} − final ${formatCents(dre.cmv.closingStockCents ?? 0)}`
    : undefined;

  const rows: Row[] = [
    { label: `(+) ${DRE_GROUP_LABELS.GROSS_REVENUE}`, cents: l.grossRevenueCents, pct: pct(l.grossRevenueCents), prevCents: p.grossRevenueCents, group: group(dre, "GROSS_REVENUE"), prevGroup: group(previous, "GROSS_REVENUE") },
    { label: `(−) ${DRE_GROUP_LABELS.DEDUCTIONS_TAXES}`, cents: l.deductionsCents, pct: pct(l.deductionsCents), prevCents: p.deductionsCents, group: group(dre, "DEDUCTIONS_TAXES"), prevGroup: group(previous, "DEDUCTIONS_TAXES"), inverse: true, negative: true },
    { label: "(=) Receita Operacional Líquida", cents: l.netRevenueCents, pct: l.netRevenueCents > 0 ? 100 : 0, prevCents: p.netRevenueCents, total: true },
    { label: "(−) CMV", cents: l.cmvCents, pct: pct(l.cmvCents), prevCents: p.cmvCents, group: group(dre, "CMV"), prevGroup: group(previous, "CMV"), inverse: true, negative: true, note: cmvNote },
    { label: `(=) Lucro Bruto · margem ${pctText(l.grossMarginPct)}`, cents: l.grossProfitCents, pct: pct(l.grossProfitCents), prevCents: p.grossProfitCents, total: true },
    { label: `(−) ${DRE_GROUP_LABELS.VARIABLE_EXPENSES}`, cents: l.variableExpensesCents, pct: pct(l.variableExpensesCents), prevCents: p.variableExpensesCents, group: group(dre, "VARIABLE_EXPENSES"), prevGroup: group(previous, "VARIABLE_EXPENSES"), inverse: true, negative: true },
    { label: `(=) Margem de Contribuição · ${pctText(l.contributionMarginPct)}`, cents: l.contributionMarginCents, pct: pct(l.contributionMarginCents), prevCents: p.contributionMarginCents, total: true },
    { label: `(−) ${DRE_GROUP_LABELS.FIXED_EXPENSES}`, cents: l.fixedExpensesCents, pct: pct(l.fixedExpensesCents), prevCents: p.fixedExpensesCents, group: group(dre, "FIXED_EXPENSES"), prevGroup: group(previous, "FIXED_EXPENSES"), inverse: true, negative: true },
    { label: `(=) Resultado Operacional (EBITDA Gerencial) · ${pctText(l.operatingMarginPct)}`, cents: l.operatingResultCents, pct: pct(l.operatingResultCents), prevCents: p.operatingResultCents, total: true },
    { label: "(+/−) Movimentações Não Operacionais", cents: l.nonOperationalCents, pct: pct(l.nonOperationalCents), prevCents: p.nonOperationalCents, group: group(dre, "NON_OPERATIONAL"), prevGroup: group(previous, "NON_OPERATIONAL") },
    { label: `(=) Lucro / Prejuízo Líquido · margem ${pctText(l.netMarginPct)}`, cents: l.netResultCents, pct: pct(l.netResultCents), prevCents: p.netResultCents, total: true },
  ];

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
      <div className={cn(COLS, "border-b border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-500")}>
        <span>Conta</span>
        <span className="text-right">Valor</span>
        <span className="text-right">% Rec. Líq.</span>
        <span className="hidden text-right sm:block">Mês anterior</span>
        <span className="hidden text-right sm:block">Variação</span>
      </div>
      {rows.map((row) => (
        <RowView key={row.label} row={row} />
      ))}
    </section>
  );
}
