import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { getAdminMenu } from "@/actions/admin";
import { AdminShell } from "@/components/admin/admin-shell";
import { AvailabilityBoard } from "@/components/admin/availability-board";
import { requireOperator } from "@/infra/auth/admin-guard";

export const metadata: Metadata = { title: "Cardápio | Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AdminMenuPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  /* Links antigos (?tab=cupons) agora vão para a tela própria de Cupons. */
  if ((await searchParams).tab === "cupons") redirect("/admin/cupons");

  const session = await requireOperator();

  const categories = await getAdminMenu();

  return (
    <AdminShell userName={session.name} role={session.role}>
      <AvailabilityBoard categories={categories} role={session.role} />
    </AdminShell>
  );
}
