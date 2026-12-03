import { and, count, eq, gt, max, sql } from "drizzle-orm";
import { NextResponse } from "next/server";

import { getActiveAdminSession as getAdminSession } from "@/infra/auth/active-session";
import { db } from "@/infra/db";
import { loadTableCalls } from "@/infra/tables/tables";
import { orders, whatsappSessions } from "@/infra/db/schema";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  /* Uma só consulta: total, último update e pedidos novos (aguardando aceite na cozinha: contador do menu). */
  const [row] = await db
    .select({
      lastUpdatedAt: max(orders.updatedAt),
      total: count(),
      newOrders: sql<number>`count(*) filter (where ${orders.status} = 'RECEIVED')`.mapWith(Number),
    })
    .from(orders)
    .where(eq(orders.tenantId, session.tenantId));

  /* Atendimentos humanos pedidos pelo bot do WhatsApp (bot pausado e ainda vigente). */
  const [handoffs] = await db
    .select({ total: count() })
    .from(whatsappSessions)
    .where(and(eq(whatsappSessions.tenantId, session.tenantId), gt(whatsappSessions.botPausedUntil, new Date())));

  /* Mesas que chamaram o garçom / pediram a conta pelo QR: entram na assinatura e disparam a atualização do painel. */
  const tableCalls = await loadTableCalls(session.tenantId).catch(() => []);

  return NextResponse.json(
    {
      tableCalls: tableCalls.map((c) => `${c.tableId}:${c.at}`).join(","),
      humanHandoffs: handoffs?.total ?? 0,
      newOrders: row?.newOrders ?? 0,
      lastUpdatedAt: row?.lastUpdatedAt ? row.lastUpdatedAt.toISOString() : null,
      total: row?.total ?? 0,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
