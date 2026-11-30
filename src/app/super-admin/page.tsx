import type { Metadata } from "next";

import { logoutSuperAdmin } from "@/actions/super-admin";
import { PlatformMark } from "@/components/admin/platform-mark";
import { SuperAdminTenants } from "@/components/super-admin/super-admin-tenants";
import { requireSuperAdmin } from "@/infra/auth/super-admin-session";
import { listTenantsOverview } from "@/infra/super-admin/tenants";

export const metadata: Metadata = { title: "Lojas | Brasko", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function SuperAdminPage() {
  const session = await requireSuperAdmin();
  const tenants = await listTenantsOverview();

  return (
    <div className="min-h-dvh bg-[#121417] text-slate-100">
      <header className="flex h-16 items-center justify-between border-b border-white/10 px-4 sm:px-8">
        <div className="flex items-center gap-3">
          <PlatformMark />
          <span className="hidden rounded-full bg-[#FF5A1F]/15 px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-widest text-[#FF5A1F] sm:inline">Operador</span>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <span className="hidden text-slate-400 sm:inline">{session.email}</span>
          <form action={logoutSuperAdmin}>
            <button type="submit" className="rounded-lg border border-white/10 px-3 py-1.5 font-semibold text-slate-200 hover:bg-white/10">
              Sair
            </button>
          </form>
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-8">
        <SuperAdminTenants tenants={tenants} baseDomain={process.env.PLATFORM_BASE_DOMAIN ?? null} panelHost={process.env.PLATFORM_PANEL_HOST ?? null} />
      </main>
    </div>
  );
}
