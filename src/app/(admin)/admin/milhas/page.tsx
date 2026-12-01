import type { Metadata } from "next";

import { getAdminMiles } from "@/actions/admin";
import { AdminShell } from "@/components/admin/admin-shell";
import { LoyaltyHeader } from "@/components/admin/loyalty-header";
import { MilesManager } from "@/components/admin/miles-manager";
import { resolveLoyalty } from "@/core/loyalty/program";
import { requireOwner } from "@/infra/auth/admin-guard";
import { getCachedStoreConfig } from "@/lib/cache/store-cache";

export const metadata: Metadata = { title: "Fidelidade | Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** Também é servida em /admin/fidelidade (endereço alternativo; /admin/milhas continua válido). */
export default async function AdminMilesPage() {
  const session = await requireOwner();
  const [data, config] = await Promise.all([getAdminMiles(), getCachedStoreConfig(session.tenantId).catch(() => null)]);
  const program = resolveLoyalty(
    config && { name: config.tenant.loyaltyProgramName, unitLabel: config.tenant.loyaltyUnitLabel, mode: config.tenant.loyaltyMode, icon: config.tenant.loyaltyIcon },
  );

  return (
    <AdminShell userName={session.name} role={session.role}>
      <LoyaltyHeader program={program} />
      {data ? <MilesManager data={data} unit={program.unitLabel} icon={program.icon} /> : <p className="py-16 text-center text-sm text-slate-500">Indisponível.</p>}
    </AdminShell>
  );
}
