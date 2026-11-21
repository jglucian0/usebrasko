import type { Metadata } from "next";

import { getAdminMarketing } from "@/actions/admin";
import { AdminShell } from "@/components/admin/admin-shell";
import { MarketingTabs } from "@/components/admin/marketing-tabs";
import { requireOwner } from "@/infra/auth/admin-guard";
import { getSalesBySource } from "@/infra/marketing/attribution";
import { getFunnelReport } from "@/infra/marketing/funnel-report";
import { getRecoveryReport } from "@/infra/marketing/recovery-report";

export const metadata: Metadata = { title: "Marketing | Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AdminMarketingPage() {
  const session = await requireOwner();
  const data = await getAdminMarketing();
  const [sales, recovery, funnel] = await Promise.all([
    getSalesBySource(session.tenantId, 30).catch(() => []),
    getRecoveryReport(session.tenantId, 30).catch(() => null),
    getFunnelReport(session.tenantId, 30).catch(() => null),
  ]);

  return (
    <AdminShell userName={session.name} role={session.role}>
      <MarketingTabs data={data} funnel={funnel} recovery={recovery} sales={sales} />
    </AdminShell>
  );
}
