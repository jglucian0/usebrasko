import type { Metadata } from "next";

import { getAdminMenu, getAdminPrintSettings, getAdminStoreSettings, getPrintAgentStatus } from "@/actions/admin";
import { AdminShell } from "@/components/admin/admin-shell";
import { KdsBoard } from "@/components/admin/kds-board";
import { requireOperator } from "@/infra/auth/admin-guard";
import { loadAdminOrders } from "@/infra/db/admin-orders";

export const metadata: Metadata = { title: "Pedidos | Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AdminOrdersPage() {
  const session = await requireOperator();

  const [orders, settings, menu, printSettings, printAgent] = await Promise.all([
    loadAdminOrders(session.tenantId),
    getAdminStoreSettings(),
    getAdminMenu(),
    getAdminPrintSettings(),
    getPrintAgentStatus(),
  ]);

  return (
    <AdminShell userName={session.name} role={session.role} fitViewport>
      <KdsBoard
        initialOrders={orders}
        initialNow={Date.now()}
        menu={menu}
        storeName={settings?.name ?? "Passaporte Burguer"}
        storePhone={settings?.phoneWhatsapp ?? null}
        etaMinutes={settings?.estimatedDeliveryMinutes ?? 40}
        canReconcile={session.role === "OWNER"}
        printSettings={printSettings}
        printAgentOnline={printAgent.online}
      />
    </AdminShell>
  );
}
