import type { Metadata } from "next";

import { getWaiterPerformance } from "@/actions/waiter-performance-admin";
import { AdminShell } from "@/components/admin/admin-shell";
import { PageHeader } from "@/components/admin/page-header";
import { WaiterPerformanceBoard } from "@/components/admin/waiter-performance-board";
import { requireOwner } from "@/infra/auth/admin-guard";

export const metadata: Metadata = { title: "Garçons | Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AdminWaitersPage({ searchParams }: { searchParams: Promise<{ dias?: string }> }) {
  const session = await requireOwner();
  const days = Number((await searchParams).dias) || 7;
  const data = await getWaiterPerformance(days);

  return (
    <AdminShell userName={session.name} role={session.role}>
      <div className="space-y-6">
        <PageHeader title="Garçons" description="Ranking de vendas, ticket médio, tempo de mesa e acerto de comissão. Escolha as métricas em Configurações → Salão & Mesas." />
        {data ? <WaiterPerformanceBoard data={data} /> : <p className="py-16 text-center text-sm text-slate-500">Não foi possível carregar.</p>}
      </div>
    </AdminShell>
  );
}
