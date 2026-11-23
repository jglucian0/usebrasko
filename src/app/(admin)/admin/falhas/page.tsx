import type { Metadata } from "next";

import { AdminShell } from "@/components/admin/admin-shell";
import { FailuresView } from "@/components/admin/failures-view";
import { PageHeader } from "@/components/admin/page-header";
import { requireOwner } from "@/infra/auth/admin-guard";
import { loadFailuresReport, parseFailurePeriod } from "@/infra/db/failures";

export const metadata: Metadata = { title: "Falhas | Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AdminFailuresPage({ searchParams }: { searchParams: Promise<{ periodo?: string }> }) {
  // Somente OWNER: KITCHEN é redirecionada para /admin/pedidos.
  const session = await requireOwner();
  const period = parseFailurePeriod((await searchParams).periodo);
  const report = await loadFailuresReport(session.tenantId, period);

  return (
    <AdminShell userName={session.name} role={session.role}>
      <div className="space-y-6">
        <PageHeader
          title="Falhas"
          description="Tudo o que deu errado em um lugar só: envios do WhatsApp, integração com o PDV, cobranças e atendimento do bot."
        />
        <FailuresView report={report} />
      </div>
    </AdminShell>
  );
}
