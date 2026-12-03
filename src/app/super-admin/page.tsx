import type { Metadata } from "next";

import { SuperAdminShell } from "@/components/super-admin/super-admin-shell";
import { SuperAdminTenants } from "@/components/super-admin/super-admin-tenants";
import { requireOperator } from "@/infra/super-admin/guard";
import { listTenantsOverview } from "@/infra/super-admin/tenants";
import { loadStoresHealth } from "@/infra/super-admin/health";

export const metadata: Metadata = { title: "Lojas | Brasko", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function SuperAdminPage() {
  const session = await requireOperator();
  /* O semáforo é um extra: se falhar, a lista de lojas continua abrindo. */
  const [tenants, health] = await Promise.all([listTenantsOverview(), loadStoresHealth().catch(() => [])]);

  return (
    <SuperAdminShell email={session.email} active="lojas">
      <SuperAdminTenants tenants={tenants} health={Object.fromEntries(health.map((h) => [h.tenantId, h.level]))} baseDomain={process.env.PLATFORM_BASE_DOMAIN ?? null} panelHost={process.env.PLATFORM_PANEL_HOST ?? null} />
    </SuperAdminShell>
  );
}
