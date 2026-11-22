import { NextResponse } from "next/server";

import { getActiveAdminSession as getAdminSession } from "@/infra/auth/active-session";
import { isOperationalRole } from "@/infra/auth/session";
import { loadAdminOrders } from "@/infra/db/admin-orders";
import { scheduleExpireSweep } from "@/infra/payments/expire-sweep";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Lista os pedidos do KDS (em andamento + concluídos hoje). O KDS usa /poll; esta rota fica só com a lista. */
export async function GET() {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  if (!isOperationalRole(session.role)) {
    return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  }

  await scheduleExpireSweep(session.tenantId);

  const orders = await loadAdminOrders(session.tenantId, { sweep: false });

  return NextResponse.json(
    { orders, serverTime: new Date().toISOString() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
