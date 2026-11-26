import { UtensilsCrossed } from "lucide-react";
import type { Metadata } from "next";

import { getStorefrontData } from "@/actions/storefront";
import { TableMenu } from "@/components/table-menu/table-menu";
import { findTableByQrToken, loadDineInSettings } from "@/infra/tables/tables";

export const dynamic = "force-dynamic";

/* O token do QR vive na URL: sem indexação e sem vazar em Referer. */
export const metadata: Metadata = {
  title: "Pedido na mesa",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

function Notice({ title, text }: { title: string; text: string }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-[#071329] p-8 text-center text-white">
      <span className="flex h-16 w-16 items-center justify-center rounded-full bg-amber-500/20 text-amber-400">
        <UtensilsCrossed className="h-8 w-8" />
      </span>
      <h1 className="text-xl font-bold">{title}</h1>
      <p className="max-w-sm text-sm text-white/70">{text}</p>
    </main>
  );
}

export default async function TableOrderPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const table = await findTableByQrToken(token);

  if (!table || !table.isActive) {
    return <Notice title="QR não reconhecido" text="Não encontramos essa mesa. Chame o garçom para fazer seu pedido." />;
  }

  const settings = await loadDineInSettings(table.tenantId);
  if (!settings.enabled || !settings.qrOrdering) {
    return <Notice title="Peça ao garçom" text="Os pedidos pelo QR não estão disponíveis agora. Chame o garçom para fazer seu pedido." />;
  }

  const data = await getStorefrontData();
  // O cardápio vem do domínio acessado: a mesa precisa ser da mesma loja.
  if (!data || data.tenant.id !== table.tenantId) {
    return <Notice title="Cardápio indisponível" text="Não conseguimos carregar o cardápio agora. Chame o garçom." />;
  }

  return (
    <TableMenu
      tenant={data.tenant}
      store={data.store}
      categories={data.categories}
      token={token}
      tableLabel={table.label}
      hasOpenSession={table.hasOpenSession}
      canOpenTable={settings.qrOpensTable}
      callEnabled={settings.callWaiterEnabled}
    />
  );
}
