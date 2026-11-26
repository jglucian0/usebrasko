import { and, asc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";

import { getActiveAdminSession as getAdminSession } from "@/infra/auth/active-session";
import { db } from "@/infra/db";
import { waiters } from "@/infra/db/schema";
import { loadUpcomingReservations } from "@/infra/tables/reservations";
import { loadDineInSettings, loadTablesBoard } from "@/infra/tables/tables";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Painel de mesas (polling leve, só leitura): mesas com estado derivado, configurações e garçons ativos. */
export async function GET() {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });

  const [settings, tables, waiterRows, reservations] = await Promise.all([
    loadDineInSettings(session.tenantId),
    loadTablesBoard(session.tenantId),
    db
      .select({ id: waiters.id, name: waiters.name })
      .from(waiters)
      .where(and(eq(waiters.tenantId, session.tenantId), eq(waiters.isActive, true)))
      .orderBy(asc(waiters.name)),
    loadUpcomingReservations(session.tenantId),
  ]);

  return NextResponse.json({ settings, tables, waiters: waiterRows, reservations }, { headers: { "Cache-Control": "no-store" } });
}
