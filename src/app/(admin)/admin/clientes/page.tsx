import type { Metadata } from "next";

import { AdminShell } from "@/components/admin/admin-shell";
import { CustomersView } from "@/components/admin/customers-view";
import { requireOwner } from "@/infra/auth/admin-guard";
import { loadAdminCustomers } from "@/infra/db/customers-admin";

export const metadata: Metadata = { title: "Clientes | Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AdminCustomersPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const session = await requireOwner();
  const { q, page } = await searchParams;

  /* Lê o banco só quando a tela é aberta ou a busca/página muda (sem polling). */
  const data = await loadAdminCustomers(session.tenantId, typeof q === "string" ? q : "", page);

  return (
    <AdminShell userName={session.name} role={session.role}>
      <CustomersView data={data} />
    </AdminShell>
  );
}
