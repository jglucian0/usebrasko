import type { Metadata } from "next";

import { getAdminCoupons, getAdminMarketing } from "@/actions/admin";
import { ModuleGuide } from "@/components/admin/module-guide";
import { AdminShell } from "@/components/admin/admin-shell";
import { DeliveryCard } from "@/components/admin/delivery-card";
import { MarketingTabs } from "@/components/admin/marketing-tabs";
import { requireOwner } from "@/infra/auth/admin-guard";
import { getSalesBySource } from "@/infra/marketing/attribution";
import { getFunnelReport } from "@/infra/marketing/funnel-report";
import { getRatingReport } from "@/infra/marketing/rating-report";
import { loadMarketingStatus } from "@/infra/marketing/readiness";
import { getRecoveryReport } from "@/infra/marketing/recovery-report";

export const metadata: Metadata = { title: "Marketing | Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AdminMarketingPage() {
  const session = await requireOwner();
  const data = await getAdminMarketing();
  const [sales, recovery, funnel, allCoupons, ratings, delivery] = await Promise.all([
    getSalesBySource(session.tenantId, 30).catch(() => []),
    getRecoveryReport(session.tenantId, 30).catch(() => null),
    getFunnelReport(session.tenantId, 30).catch(() => null),
    getAdminCoupons().catch(() => []),
    getRatingReport(session.tenantId, 30).catch(() => null),
    loadMarketingStatus(session.tenantId).catch(() => null),
  ]);
  const coupons = allCoupons
    .filter((c) => !c.personal && c.isActive && !(c.expiresAt && new Date(c.expiresAt).getTime() <= Date.now()))
    .map((c) => ({
      code: c.code,
      label: `${c.code} — ${c.freeProductId ? `brinde${c.freeShipping ? " + frete grátis" : ""}` : c.freeShipping && c.value === 0 ? "frete grátis" : c.type === "PERCENT" ? `${c.value}%` : `R$ ${(c.value / 100).toFixed(2).replace(".", ",")}`}`,
    }));

  return (
    <AdminShell userName={session.name} role={session.role}>
      <ModuleGuide module="marketing" tenantId={session.tenantId} />
      <MarketingTabs delivery={delivery ? <DeliveryCard status={delivery} /> : null} ratings={ratings} coupons={coupons} data={data} funnel={funnel} recovery={recovery} sales={sales} />
    </AdminShell>
  );
}
