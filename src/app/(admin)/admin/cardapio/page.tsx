import { resolveStoreTheme } from "@/core/brand/store-theme";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { getAdminMenu } from "@/actions/admin";
import { AdminShell } from "@/components/admin/admin-shell";
import { AvailabilityBoard } from "@/components/admin/availability-board";
import { requireOperator } from "@/infra/auth/admin-guard";
import { resolveLoyalty } from "@/core/loyalty/program";
import { getCachedStoreConfig, getModulesOrAll } from "@/lib/cache/store-cache";
import { isPassportBrand } from "@/core/themes/passport-travel/identity";

export const metadata: Metadata = { title: "Cardápio | Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AdminMenuPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  /* Links antigos (?tab=cupons) agora vão para a tela própria de Cupons. */
  if ((await searchParams).tab === "cupons") redirect("/admin/cupons");

  const session = await requireOperator();

  /* Dados da loja do preview vêm do cache (tag store-config): nenhuma consulta extra ao banco. */
  const [categories, config, modules] = await Promise.all([
    getAdminMenu(),
    getCachedStoreConfig(session.tenantId).catch(() => null),
    getModulesOrAll(session.tenantId),
  ]);
  const store = {
    name: config?.tenant.name ?? "",
    logoUrl: config?.tenant.logoUrl ?? null,
    flagship: isPassportBrand(config?.tenant.slug),
    marketing: modules.marketing,
    theme: resolveStoreTheme(config?.tenant.theme),
    loyalty: resolveLoyalty(
      config && { name: config.tenant.loyaltyProgramName, unitLabel: config.tenant.loyaltyUnitLabel, mode: config.tenant.loyaltyMode, icon: config.tenant.loyaltyIcon },
    ),
  };

  return (
    <AdminShell userName={session.name} role={session.role}>
      <AvailabilityBoard categories={categories} role={session.role} store={store} />
    </AdminShell>
  );
}
