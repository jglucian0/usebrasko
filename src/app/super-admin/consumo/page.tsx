import type { Metadata } from "next";

import { SuperAdminShell } from "@/components/super-admin/super-admin-shell";
import { UsageCardView } from "@/components/super-admin/usage-card";
import { brl } from "@/core/super-admin/usage";
import { requireOperator } from "@/infra/super-admin/guard";
import { loadUsageReport } from "@/infra/super-admin/usage-report";

export const metadata: Metadata = { title: "Consumo | Brasko", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const monthName = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", month: "long", year: "numeric" });

export default async function UsagePage() {
  const session = await requireOperator();
  const report = await loadUsageReport();

  return (
    <SuperAdminShell email={session.email} active="consumo">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Consumo das APIs</h1>
          <p className="text-sm text-slate-400">
            {monthName.format(new Date(`${report.month}-01T00:00:00Z`))} ({report.month})
          </p>
        </div>
        <p className="rounded-2xl border border-white/10 bg-[#1B1F24] px-4 py-2 text-right">
          <span className="block text-xs text-slate-400">Soma dos custos estimados</span>
          <span className="text-lg font-bold text-white">{brl(report.totalCostCents)}</span>
        </p>
      </div>

      {report.migrationPending ? (
        <p className="mb-4 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-200">
          Os contadores ainda não existem neste banco: rode npm run db:migrate-api-usage.
        </p>
      ) : null}

      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {report.cards.map((card) => (
          <UsageCardView key={card.id} card={card} />
        ))}
      </ul>

      <p className="mt-4 text-xs leading-relaxed text-slate-500">
        Valores estimados com preços de tabela e câmbio configurado: a fatura de cada provedor é a referência. Os contadores de IA, WhatsApp e e-mail começam na data em que esta tela entrou no ar. O mês vira à meia-noite UTC.
      </p>
    </SuperAdminShell>
  );
}
