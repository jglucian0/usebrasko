import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import Link from "next/link";

import { ScrollActiveNav } from "@/components/admin/scroll-active-nav";
import { buttonVariants } from "@/components/ui/button";
import { MONTH_REGEX, previousMonth } from "@/core/finance/chart-of-accounts";
import { storeDate } from "@/core/finance/ledger-rules";
import { isPeriodLocked, lastDayOfMonth, planClose, planReopen } from "@/core/finance/closing";
import { calculateCmvDivergence } from "@/core/inventory/cmv";
import { loadClosedUntil, loadClosingHistory } from "@/infra/finance/closing";
import { loadDrawer } from "@/infra/finance/drawer";
import { loadMonthlyDre, loadStockNote } from "@/infra/finance/dre-service";
import { loadAccounts, loadEntriesForMonth, loadFinanceSettings } from "@/infra/finance/ledger";
import { loadStockValueCents, loadTheoreticalCmvCents } from "@/infra/inventory/stock";
import { db } from "@/infra/db";
import { products } from "@/infra/db/schema";
import { loadFiscalConfigView } from "@/infra/fiscal/nfce";
import { loadTaxConfig } from "@/infra/tax/tax-settings";
import { cn } from "@/lib/utils";

import { asc, eq } from "drizzle-orm";

import { ChartManager } from "./chart-manager";
import { ClosingControls } from "./closing-controls";
import { CmvPanel } from "./cmv-panel";
import { DreView } from "./dre-view";
import { EntriesManager } from "./entries-manager";
import { TaxFiscalForm } from "./tax-fiscal-form";

export const FINANCE_TABS = [
  { id: "visao", label: "Visão Geral" },
  { id: "dre", label: "DRE Gerencial" },
  { id: "lancamentos", label: "Lançamentos & Compras" },
  { id: "contas", label: "Plano de Contas" },
  { id: "impostos", label: "Impostos & Fiscal" },
  { id: "conciliacao", label: "Conciliação" },
] as const;
export type FinanceTab = (typeof FINANCE_TABS)[number]["id"];

export function parseFinanceTab(value: string | undefined): FinanceTab {
  // A conciliação tem rota própria (/admin/financeiro/conciliacao): não é uma aba de ?aba=.
  return FINANCE_TABS.some((t) => t.id === value && t.id !== "conciliacao") ? (value as FinanceTab) : "visao";
}

/** Mês `YYYY-MM` válido (e não futuro); padrão: mês corrente. */
export function parseMonth(value: string | undefined): string {
  const current = storeDate(new Date()).slice(0, 7);
  return value && MONTH_REGEX.test(value) && value <= current ? value : current;
}

export function nextMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const name = new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("pt-BR", { month: "long", timeZone: "UTC" });
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} de ${y}`;
}

export function FinanceNav({ active, month, regime }: { active: FinanceTab; month: string; regime: "competencia" | "caixa" }) {
  return (
    <ScrollActiveNav label="Seções do financeiro" className="relative flex w-fit max-w-full overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 [scrollbar-width:none]">
      {FINANCE_TABS.map((tab) => (
        <Link
          key={tab.id}
          href={tab.id === "visao" ? "/admin/financeiro" : tab.id === "conciliacao" ? "/admin/financeiro/conciliacao" : `/admin/financeiro?aba=${tab.id}&mes=${month}${tab.id === "dre" ? `&regime=${regime}` : ""}`}
          aria-current={tab.id === active ? "page" : undefined}
          className={cn(
            "shrink-0 rounded-lg px-3.5 py-1.5 text-sm font-semibold transition",
            tab.id === active ? "bg-[#F59E0B] text-[#0B131E]" : "text-slate-600 hover:text-slate-900",
          )}
        >
          {tab.label}
        </Link>
      ))}
    </ScrollActiveNav>
  );
}

function MonthPicker({ aba, month, regime }: { aba: FinanceTab; month: string; regime: "competencia" | "caixa" }) {
  const current = storeDate(new Date()).slice(0, 7);
  const href = (m: string) => `/admin/financeiro?aba=${aba}&mes=${m}${aba === "dre" ? `&regime=${regime}` : ""}`;
  const next = nextMonth(month);
  return (
    <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
      <Link href={href(previousMonth(month))} aria-label="Mês anterior" className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100">
        <ChevronLeft className="h-4 w-4" />
      </Link>
      <span className="min-w-36 text-center text-sm font-semibold">{monthLabel(month)}</span>
      {next <= current ? (
        <Link href={href(next)} aria-label="Próximo mês" className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100">
          <ChevronRight className="h-4 w-4" />
        </Link>
      ) : (
        <span className="p-1.5 text-slate-300">
          <ChevronRight className="h-4 w-4" />
        </span>
      )}
    </div>
  );
}

export function FinanceToolbar({ aba, month, regime }: { aba: FinanceTab; month: string; regime: "competencia" | "caixa" }) {
  return (
    <>
      <MonthPicker aba={aba} month={month} regime={regime} />
      {aba === "dre" ? (
        <div className="flex rounded-xl border border-slate-200 bg-white p-1" role="group" aria-label="Regime">
          {(["competencia", "caixa"] as const).map((r) => (
            <Link
              key={r}
              href={`/admin/financeiro?aba=dre&mes=${month}&regime=${r}`}
              aria-current={r === regime ? "true" : undefined}
              className={cn("rounded-lg px-3 py-1.5 text-sm font-semibold transition", r === regime ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900")}
            >
              {r === "competencia" ? "Competência" : "Caixa"}
            </Link>
          ))}
        </div>
      ) : null}
      {aba === "dre" || aba === "lancamentos" ? (
        <a
          href={`/api/admin/financeiro/contador?mes=${month}&regime=${regime}`}
          download
          className={buttonVariants({ variant: "outline", size: "md", className: "border-slate-200 bg-white text-slate-700" })}
        >
          <Download className="h-4 w-4" /> Exportar para Contador
        </a>
      ) : null}
    </>
  );
}

export async function DreSection({ tenantId, month, regime }: { tenantId: string; month: string; regime: "competencia" | "caixa" }) {
  const [report, previous, theoreticalCents, closedUntil, history] = await Promise.all([
    loadMonthlyDre(tenantId, month),
    loadMonthlyDre(tenantId, previousMonth(month)),
    loadTheoreticalCmvCents(tenantId, month).catch(() => 0),
    loadClosedUntil(tenantId),
    loadClosingHistory(tenantId, 8),
  ]);
  const closePlan = planClose({ month, closedUntil, today: storeDate(new Date()) });
  const reopenPlan = planReopen({ month, closedUntil });
  const monthClosed = isPeriodLocked(lastDayOfMonth(month), closedUntil);
  const caixa = regime === "caixa";
  // CMV real = estoque inicial + compras - estoque final (só existe quando o estoque final foi informado).
  const realCents = report.competence.cmv.inventoryApplied ? report.competence.lines.cmvCents : null;
  return (
    <div className="space-y-3">
      <ClosingControls
        month={month}
        monthLabel={monthLabel(month)}
        closedUntil={closedUntil}
        monthClosed={monthClosed}
        canClose={closePlan.ok}
        closeHint={closePlan.ok ? null : closePlan.message}
        canReopen={reopenPlan.ok}
        history={history}
      />
      <p className="text-sm text-slate-500">
        {caixa
          ? "Regime de caixa: conta o dinheiro pela data em que entrou ou saiu (cartão de crédito online só entra após ~30 dias). Não usa inventário."
          : "Regime de competência: conta cada venda e cada gasto no mês em que aconteceu, mesmo que o dinheiro entre ou saia depois."}{" "}
        Toque num grupo para ver as contas.
      </p>
      <DreView dre={caixa ? report.cash : report.competence} previous={caixa ? previous.cash : previous.competence} />
      {!caixa ? <CmvPanel theoreticalCents={theoreticalCents} realCents={realCents} divergence={calculateCmvDivergence({ theoreticalCents, realCents })} /> : null}
      {!caixa && report.closingStockCents === null ? (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
          O CMV deste mês considera só as compras lançadas. Informe o estoque final em <strong>Lançamentos &amp; Compras</strong> para usar CMV = estoque inicial + compras − estoque final.
        </p>
      ) : null}
    </div>
  );
}

export async function EntriesSection({ tenantId, month }: { tenantId: string; month: string }) {
  const today = storeDate(new Date());
  const drawerDate = today.startsWith(month) ? today : `${month}-01`;
  const [accounts, entries, report, stockNote, drawer, stockValueCents] = await Promise.all([
    loadAccounts(tenantId),
    loadEntriesForMonth(tenantId, month),
    loadMonthlyDre(tenantId, month),
    loadStockNote(tenantId, month),
    loadDrawer(tenantId, drawerDate),
    loadStockValueCents(tenantId).catch(() => 0),
  ]);
  return (
    <EntriesManager
      month={month}
      today={today}
      accounts={accounts.filter((a) => a.active).map((a) => ({ id: a.id, code: a.code, name: a.name, nature: a.nature }))}
      entries={entries}
      closingStockCents={report.closingStockCents}
      stockNotes={stockNote}
      stockValueCents={stockValueCents}
      drawer={drawer}
    />
  );
}

export async function ChartSection({ tenantId }: { tenantId: string }) {
  const [accounts, settings] = await Promise.all([loadAccounts(tenantId), loadFinanceSettings(tenantId)]);
  return <ChartManager accounts={accounts.map((a) => ({ id: a.id, code: a.code, name: a.name, dreGroup: a.dreGroup, nature: a.nature, isSystem: a.isSystem, active: a.active }))} settings={settings} />;
}

export async function TaxSection({ tenantId, month }: { tenantId: string; month: string }) {
  const [{ settings, configured }, fiscal, productRows, report] = await Promise.all([
    loadTaxConfig(tenantId),
    loadFiscalConfigView(tenantId),
    db.select({ id: products.id, name: products.name }).from(products).where(eq(products.tenantId, tenantId)).orderBy(asc(products.name)),
    loadMonthlyDre(tenantId, month),
  ]);
  return <TaxFiscalForm tax={settings} products={productRows} fiscal={fiscal} configured={configured} rtcMonthCents={report.competence.lines.grossRevenueCents} />;
}
