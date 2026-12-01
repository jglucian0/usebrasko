import type { Metadata } from "next";

import { getAdminMenu, getAdminPrintSettings, getAdminStoreSettings, getPrintAgentStatus } from "@/actions/admin";
import { AdminShell } from "@/components/admin/admin-shell";
import { KdsBoard } from "@/components/admin/kds-board";
import { OnboardingChecklist } from "@/components/admin/onboarding-checklist";
import { getCachedOnboarding } from "@/infra/onboarding/status";
import { redirectToActivationIfPending } from "@/infra/onboarding/gate";
import { requireOperator } from "@/infra/auth/admin-guard";
import { loadAdminOrders } from "@/infra/db/admin-orders";
import { findOpenShiftDate } from "@/infra/finance/drawer";
import { getCachedStoreConfig } from "@/lib/cache/store-cache";

export const metadata: Metadata = { title: "Pedidos | Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AdminOrdersPage() {
  const session = await requireOperator();
  await redirectToActivationIfPending(session);

  const [orders, settings, menu, printSettings, printAgent, onboarding, storeConfig] = await Promise.all([
    loadAdminOrders(session.tenantId),
    getAdminStoreSettings(),
    getAdminMenu(),
    getAdminPrintSettings(),
    getPrintAgentStatus(),
    /* Só o dono configura a loja; a cozinha não vê o checklist. */
    session.role === "OWNER" ? getCachedOnboarding(session.tenantId).catch(() => null) : Promise.resolve(null),
    getCachedStoreConfig(session.tenantId).catch(() => null),
  ]);
  /* Indicador do botão "Caixa" (só o dono): uma consulta pequena ao carregar; o detalhe é lido sob demanda no modal. */
  const cashRegisterOpen =
    session.role === "OWNER" ? await findOpenShiftDate(session.tenantId).then((d) => d !== null).catch(() => false) : undefined;

  return (
    <AdminShell userName={session.name} role={session.role} fitViewport>
      {onboarding ? <OnboardingChecklist progress={onboarding} /> : null}
      <KdsBoard
        initialOrders={orders}
        initialNow={Date.now()}
        menu={menu}
        storeName={settings?.name ?? "Sua loja"}
        storePhone={settings?.phoneWhatsapp ?? null}
        etaMinutes={settings?.estimatedDeliveryMinutes ?? 40}
        canReconcile={session.role === "OWNER"}
        cashRegisterOpen={cashRegisterOpen}
        printSettings={printSettings}
        printAgentOnline={printAgent.online}
        niche={storeConfig?.tenant.niche}
      />
    </AdminShell>
  );
}
