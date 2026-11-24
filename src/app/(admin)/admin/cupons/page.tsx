import type { Metadata } from "next";

import { getAdminCoupons, getAdminMenu } from "@/actions/admin";
import { AdminShell } from "@/components/admin/admin-shell";
import { CouponsView } from "@/components/admin/coupons-view";
import { requireOwner } from "@/infra/auth/admin-guard";

export const metadata: Metadata = { title: "Cupons | Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AdminCouponsPage() {
  const session = await requireOwner();

  const [categories, coupons] = await Promise.all([getAdminMenu(), getAdminCoupons()]);

  return (
    <AdminShell userName={session.name} role={session.role}>
      <CouponsView coupons={coupons} products={categories.flatMap((c) => c.products.map((p) => ({ id: p.id, name: p.name })))} />
    </AdminShell>
  );
}
