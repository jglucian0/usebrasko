import type { Metadata } from "next";
import type { ReactNode } from "react";

import { ModulesProvider } from "@/components/admin/modules-context";
import { PanelBrandProvider } from "@/components/admin/panel-brand-context";
import { getPanelBrand } from "@/infra/brand/panel-brand";
import { getAdminSession } from "@/infra/auth/session";
import { getModulesOrAll } from "@/lib/cache/store-cache";
import { ALL_MODULES } from "@/core/store/modules";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * Lê os módulos ligados do cache (tag `store-config`) e entrega ao menu lateral. A sessão vem só do cookie (sem Neon);
 * sem sessão (login) ou com erro de leitura mostra tudo, para nunca esconder uma função por causa de uma falha.
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const session = await getAdminSession().catch(() => null);
  const modules = session ? await getModulesOrAll(session.tenantId) : ALL_MODULES;
  const panelBrand = session ? await getPanelBrand(session.tenantId) : { own: false, storeName: "" };
  return (
    <PanelBrandProvider brand={panelBrand}>
      <ModulesProvider modules={modules}>{children}</ModulesProvider>
    </PanelBrandProvider>
  );
}
