import { and, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";

import { getAuthSession } from "@/infra/auth/customer-session";
import { db } from "@/infra/db";
import { orders } from "@/infra/db/schema";
import { isJobWithinOperatingWindow } from "@/lib/cron/guard";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
/** Só os pedidos recentes: o resto é histórico e não muda. */
const LIVE_WINDOW = 20;

/** Polling leve do "Meu Passaporte": status dos pedidos do cliente, sem renderizar a árvore RSC. */
export async function GET() {
  /* Primeira coisa: fora do expediente (+2 h de tolerância para pedidos ativos) nada acorda o Neon. */
  if (!(await isJobWithinOperatingWindow("orderTracking"))) {
    return NextResponse.json({ error: "STORE_CLOSED" }, { status: 403, headers: NO_STORE });
  }

  const session = await getAuthSession();
  if (!session) {
    return NextResponse.json({ error: "Sessão expirada. Entre novamente." }, { status: 401, headers: NO_STORE });
  }

  const rows = await db
    .select({ id: orders.id, status: orders.status, cancelReason: orders.cancelReason })
    .from(orders)
    .where(and(eq(orders.tenantId, session.tenantId), eq(orders.customerId, session.customerId)))
    .orderBy(desc(orders.createdAt))
    .limit(LIVE_WINDOW);

  return NextResponse.json({ orders: rows }, { headers: NO_STORE });
}
