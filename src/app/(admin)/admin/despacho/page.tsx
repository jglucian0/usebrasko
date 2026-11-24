import type { Metadata } from "next";

import { getDispatchData } from "@/actions/dispatch-admin";
import { AdminShell } from "@/components/admin/admin-shell";
import { DispatchBoard } from "@/components/admin/dispatch-board";
import { PageHeader } from "@/components/admin/page-header";
import { requireOperator } from "@/infra/auth/admin-guard";

export const metadata: Metadata = { title: "Despacho | Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AdminDispatchPage() {
  const session = await requireOperator();
  const data = await getDispatchData();

  return (
    <AdminShell userName={session.name} role={session.role}>
      <div className="space-y-6">
        <PageHeader title="Despacho e acerto" description="Atribua entregas prontas a um entregador e acerte o caixa dele no fim do turno." />
        {data ? <DispatchBoard data={data} isOwner={session.role === "OWNER"} /> : <p className="py-16 text-center text-sm text-slate-500">Não foi possível carregar.</p>}
      </div>
    </AdminShell>
  );
}
