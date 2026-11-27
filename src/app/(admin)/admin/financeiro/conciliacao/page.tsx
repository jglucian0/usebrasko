import type { Metadata } from "next";

import { AdminShell } from "@/components/admin/admin-shell";
import { FinanceNav } from "@/components/admin/finance/finance-sections";
import { ReconciliationBoard } from "@/components/admin/finance/reconciliation-board";
import { PageHeader } from "@/components/admin/page-header";
import { storeDate } from "@/core/finance/ledger-rules";
import { requireOwner } from "@/infra/auth/admin-guard";
import { loadIgnored, loadReconciliation } from "@/infra/banking/reconciliation";
import { getModulesOrAll } from "@/lib/cache/store-cache";
import { loadAccounts } from "@/infra/finance/ledger";

export const metadata: Metadata = { title: "Conciliação bancária | Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** `12,5` ou `12.5` -> número; fora de [0, max] vira 0. */
function parseTolerance(value: string | undefined, max: number): number {
  const n = Number((value ?? "").replace(",", "."));
  return Number.isFinite(n) && n >= 0 && n <= max ? n : 0;
}

export default async function ReconciliationPage({ searchParams }: { searchParams: Promise<{ taxa?: string; fixo?: string }> }) {
  const session = await requireOwner();
  const query = await searchParams;
  const modules = await getModulesOrAll(session.tenantId);
  const toleranceBps = Math.round(parseTolerance(query.taxa, 20) * 100);
  const toleranceCents = Math.round(parseTolerance(query.fixo, 1000) * 100);

  const [view, ignored, accounts] = await Promise.all([
    loadReconciliation(session.tenantId, { toleranceBps, toleranceCents }),
    loadIgnored(session.tenantId),
    loadAccounts(session.tenantId),
  ]);

  return (
    <AdminShell userName={session.name} role={session.role}>
      <div className="space-y-6">
        <PageHeader
          title="Financeiro"
          description="Importe o extrato OFX do banco, confirme as sugestões de conciliação e lance o que não estava no sistema (tarifas, débitos automáticos)."
          tabs={<FinanceNav active="conciliacao" month={storeDate(new Date()).slice(0, 7)} regime="competencia" modules={modules} />}
        />
        <ReconciliationBoard
          transactions={view.transactions.map((t) => ({
            id: t.id,
            bankAccountLabel: t.bankAccountLabel,
            postedDate: t.postedDate,
            amountCents: t.amountCents,
            memo: t.memo,
            suggestion: t.suggestion
              ? { entryId: t.suggestion.entryId, amountDiffCents: t.suggestion.amountDiffCents, businessDayDiff: t.suggestion.businessDayDiff, exact: t.suggestion.exact }
              : null,
          }))}
          candidates={Object.fromEntries(
            Object.entries(view.candidates).map(([id, c]) => [
              id,
              { id: c.id, description: c.description, amountCents: c.amountCents, date: c.date, direction: c.direction, accountCode: c.accountCode, accountName: c.accountName, status: c.status },
            ]),
          )}
          accounts={accounts
            .filter((a) => a.active)
            .map((a) => ({ id: a.id, code: a.code, name: a.name, nature: a.nature, nonOperational: a.dreGroup === "NON_OPERATIONAL" }))}
          ignored={ignored.map((t) => ({ id: t.id, postedDate: t.postedDate, amountCents: t.amountCents, memo: t.memo }))}
          batchSuggestions={Object.fromEntries(Object.entries(view.batchSuggestions).map(([id, b]) => [id, { entryIds: b.entryIds, sumCents: b.sumCents, diffCents: b.diffCents }]))}
          counts={view.counts}
          toleranceCents={toleranceCents}
          toleranceBps={toleranceBps}
        />
      </div>
    </AdminShell>
  );
}
