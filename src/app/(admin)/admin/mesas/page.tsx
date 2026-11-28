import type { Metadata } from "next";

import { getTablesBoard } from "@/actions/tables-admin";
import { ModuleGuide } from "@/components/admin/module-guide";
import { AdminShell } from "@/components/admin/admin-shell";
import { PageHeader } from "@/components/admin/page-header";
import { TablesBoard } from "@/components/admin/tables-board";
import { requireOperator } from "@/infra/auth/admin-guard";

export const metadata: Metadata = { title: "Mesas | Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AdminTablesPage() {
  const session = await requireOperator();
  const result = await getTablesBoard();

  return (
    <AdminShell userName={session.name} role={session.role}>
      <div className="space-y-6">
        <ModuleGuide module="dineIn" tenantId={session.tenantId} />
        <PageHeader title="Mesas" description="Mesas livres, ocupadas e a limpar, com o tempo de uso e a conta de cada uma." />
        {result.ok ? (
          <TablesBoard initial={result.data} isOwner={session.role === "OWNER"} />
        ) : (
          <p className="py-16 text-center text-sm text-slate-500">Não foi possível carregar as mesas.</p>
        )}
      </div>
    </AdminShell>
  );
}
