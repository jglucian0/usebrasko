import { and, count, eq, gt } from "drizzle-orm";
import { NextResponse } from "next/server";

import { getActiveAdminSession as getAdminSession } from "@/infra/auth/active-session";
import { isOperationalRole } from "@/infra/auth/session";
import { db } from "@/infra/db";
import { loadAdminOrders } from "@/infra/db/admin-orders";
import { loadTableCalls } from "@/infra/tables/tables";
import { whatsappSessions } from "@/infra/db/schema";
import { scheduleExpireSweep } from "@/infra/payments/expire-sweep";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Polling único do painel (KDS): pedidos + contadores numa só chamada JSON, no lugar de revalidar a árvore RSC
 * ou de chamar /orders e /ping em sequência. Os "novos" saem da própria lista (RECEIVED nunca é terminal).
 */
export async function GET() {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  if (!isOperationalRole(session.role)) {
    return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  }

  await scheduleExpireSweep(session.tenantId);

  const [orders, [handoffs], tableCalls] = await Promise.all([
    loadAdminOrders(session.tenantId, { sweep: false }),
    /* Atendimentos humanos pedidos pelo bot do WhatsApp (bot pausado e ainda vigente). */
    db.select({ total: count() }).from(whatsappSessions).where(and(eq(whatsappSessions.tenantId, session.tenantId), gt(whatsappSessions.botPausedUntil, new Date()))),
    loadTableCalls(session.tenantId).catch(() => []),
  ]);

  return NextResponse.json(
    {
      orders,
      serverTime: new Date().toISOString(),
      newOrders: orders.filter((o) => o.status === "RECEIVED").length,
      humanHandoffs: handoffs?.total ?? 0,
      tableCalls,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
