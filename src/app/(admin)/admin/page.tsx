import { redirect } from "next/navigation";

import { getActiveAdminSession } from "@/infra/auth/active-session";
import { redirectToActivationIfPending } from "@/infra/onboarding/gate";

export const dynamic = "force-dynamic";

/** Porta de entrada do painel: dono com ativação pendente cai no roteiro guiado; os demais, nos pedidos. */
export default async function AdminIndexPage() {
  const session = await getActiveAdminSession().catch(() => null);
  if (session) await redirectToActivationIfPending(session);
  redirect("/admin/pedidos");
}
