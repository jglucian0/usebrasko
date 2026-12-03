import type { Metadata } from "next";
import type { ReactNode } from "react";

import { AdminProfileProvider } from "@/components/admin/admin-profile-context";
import { ModulesProvider } from "@/components/admin/modules-context";
import { PanelBrandProvider } from "@/components/admin/panel-brand-context";
import { StorefrontOriginProvider } from "@/components/admin/storefront-origin-context";
import { getStorefrontOrigin } from "@/infra/tenant/storefront-origin";
import { PLATFORM_SITE_ICONS } from "@/infra/brand/icons";
import { getPanelBrand } from "@/infra/brand/panel-brand";
import { getAdminSession } from "@/infra/auth/session";
import { getCachedStoreConfig, getModulesOrAll } from "@/lib/cache/store-cache";
import { SuspendedNotice } from "@/components/admin/suspended-notice";
import { ALL_MODULES } from "@/core/store/modules";

/** Aba do painel: ícone da loja só no plano "marca própria"; nos demais, o da Brasko (o cardápio segue com o da loja). */
export async function generateMetadata(): Promise<Metadata> {
  const session = await getAdminSession().catch(() => null);
  const brand = session ? await getPanelBrand(session.tenantId) : { own: false };
  return { robots: { index: false, follow: false }, ...(brand.own ? {} : { icons: PLATFORM_SITE_ICONS }) };
}

/**
 * Lê os módulos ligados do cache (tag `store-config`) e entrega ao menu lateral. A sessão vem só do cookie (sem Neon);
 * sem sessão (login) ou com erro de leitura mostra tudo, para nunca esconder uma função por causa de uma falha.
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const session = await getAdminSession().catch(() => null);
  const modules = session ? await getModulesOrAll(session.tenantId) : ALL_MODULES;
  const panelBrand = session ? await getPanelBrand(session.tenantId) : { own: false, storeName: "" };
  const storefront = session ? await getStorefrontOrigin(session.tenantId) : null;
  const suspended = session ? !!(await getCachedStoreConfig(session.tenantId).catch(() => null))?.settings.suspended : false;
  return (
    <PanelBrandProvider brand={panelBrand}>
      <AdminProfileProvider profile={{ avatarUrl: session?.avatarUrl ?? null }}>
        <StorefrontOriginProvider origin={storefront}>
          <ModulesProvider modules={modules}>{children}</ModulesProvider>
          {suspended ? <SuspendedNotice /> : null}
        </StorefrontOriginProvider>
      </AdminProfileProvider>
    </PanelBrandProvider>
  );
}
