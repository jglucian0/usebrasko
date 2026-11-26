import { redirect } from "next/navigation";

import { getStorefrontData } from "@/actions/storefront";
import { WaiterApp } from "@/components/waiter/waiter-app";
import { getWaiterSession } from "@/infra/auth/waiter-session";
import { loadDineInSettings } from "@/infra/tables/tables";
import { loadWaiterBoard } from "@/infra/tables/waiter-board";

export const dynamic = "force-dynamic";

export default async function WaiterHomePage() {
  const session = await getWaiterSession();
  if (!session) redirect("/garcom/login");

  const [data, board, settings] = await Promise.all([
    getStorefrontData(),
    loadWaiterBoard(session.tenantId, session.waiterId),
    loadDineInSettings(session.tenantId),
  ]);
  // O cardápio vem do domínio acessado: o garçom precisa ser da mesma loja.
  if (!data || data.tenant.id !== session.tenantId || !board) {
    return <p className="p-8 text-center text-sm text-white/70">Não foi possível carregar o app agora. Tente de novo em instantes.</p>;
  }

  return (
    <WaiterApp
      name={session.name}
      tenant={data.tenant}
      categories={data.categories}
      storeOpen={data.store.isOpen}
      initial={board}
      alertMinutes={settings.tableTimeAlertMinutes}
    />
  );
}
