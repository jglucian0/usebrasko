import type { Metadata } from "next";

import { getAdminStoreSettings } from "@/actions/admin";
import { TableQrSheet } from "@/components/admin/table-qr-sheet";
import { requireOwner } from "@/infra/auth/admin-guard";
import { loadTablesBoard } from "@/infra/tables/tables";
import { getStorefrontOrigin } from "@/infra/tenant/storefront-origin";

export const metadata: Metadata = { title: "QR Codes das mesas | Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function TableQrPage({ searchParams }: { searchParams: Promise<{ mesa?: string }> }) {
  const session = await requireOwner();
  const { mesa } = await searchParams;
  const [tables, settings, origin] = await Promise.all([loadTablesBoard(session.tenantId), getAdminStoreSettings(), getStorefrontOrigin(session.tenantId)]);
  const list = tables.filter((t) => t.isActive && (!mesa || t.id === mesa));

  return (
    <main className="min-h-dvh bg-white">
      <TableQrSheet tables={list.map((t) => ({ id: t.id, label: t.label, area: t.area, qrToken: t.qrToken }))} origin={origin} storeName={settings?.name ?? "Sua loja"} />
    </main>
  );
}
