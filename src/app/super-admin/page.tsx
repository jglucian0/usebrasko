import type { Metadata } from "next";

import { SuperAdminShell } from "@/components/super-admin/super-admin-shell";
import { SuperAdminTenants } from "@/components/super-admin/super-admin-tenants";
import { requireSuperAdmin } from "@/infra/auth/super-admin-session";
import { listTenantsOverview } from "@/infra/super-admin/tenants";

export const metadata: Metadata = { title: "Lojas | Brasko", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function SuperAdminPage() {
  const session = await requireSuperAdmin();
  const tenants = await listTenantsOverview();

  return (
    <SuperAdminShell email={session.email} active="lojas">
      <SuperAdminTenants tenants={tenants} baseDomain={process.env.PLATFORM_BASE_DOMAIN ?? null} panelHost={process.env.PLATFORM_PANEL_HOST ?? null} />
    </SuperAdminShell>
  );
}
