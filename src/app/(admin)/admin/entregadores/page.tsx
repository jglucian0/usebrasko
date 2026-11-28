import type { Metadata } from "next";

import { getCourierSettlements } from "@/actions/dispatch-admin";
import { AdminShell } from "@/components/admin/admin-shell";
import { CourierSettlementBoard } from "@/components/admin/courier-settlement-board";
import { PageHeader } from "@/components/admin/page-header";
import { requireOwner } from "@/infra/auth/admin-guard";

export const metadata: Metadata = { title: "Entregadores | Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AdminCouriersPage() {
  const session = await requireOwner();
  const settlements = await getCourierSettlements();

  return (
    <AdminShell userName={session.name} role={session.role}>
      <div className="space-y-6">
        <PageHeader title="Entregadores" description="Acerte o caixa de cada entregador no fim do turno: taxas a repassar, dinheiro a devolver e maquininha." />
        {settlements ? <CourierSettlementBoard settlements={settlements} /> : <p className="py-16 text-center text-sm text-slate-500">Não foi possível carregar.</p>}
      </div>
    </AdminShell>
  );
}
