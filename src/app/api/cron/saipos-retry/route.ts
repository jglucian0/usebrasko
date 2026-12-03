import { createHash, timingSafeEqual } from "node:crypto";

import { NextResponse, type NextRequest } from "next/server";

import { watchFromSaiposRetry } from "@/infra/super-admin/monitor";
import { OUTSIDE_HOURS_BODY } from "@/lib/cron/business-hours";
import { isAnyStoreWithinOperatingWindow } from "@/lib/cron/guard";
import { retryPendingSaiposOrders } from "@/lib/saipos";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

function authorized(header: string | null, secret: string): boolean {
  if (!header?.startsWith("Bearer ")) return false;
  const a = createHash("sha256").update(header.slice(7)).digest();
  const b = createHash("sha256").update(secret).digest();
  return timingSafeEqual(a, b);
}

/**
 * Reenvia ao Saipos os pedidos liberados que não chegaram (ex.: limite de subrequests do Worker no Cardápio Rápido).
 * Invocação própria = orçamento de subrequests novo. Chamar a cada 2 min com `Authorization: Bearer ${CRON_SECRET}`.
 * Só roda no horário de funcionamento da loja (+1 h): fora dele responde 200 sem tocar no banco (o Neon dorme).
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !authorized(request.headers.get("authorization"), secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!(await isAnyStoreWithinOperatingWindow("saiposRetry"))) return NextResponse.json(OUTSIDE_HOURS_BODY);
  const result = await retryPendingSaiposOrders().catch(() => ({ checked: 0, synced: 0 }));
  await watchFromSaiposRetry();
  return NextResponse.json({ ok: true, ...result }, { headers: { "Cache-Control": "no-store" } });
}
