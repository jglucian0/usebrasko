import { createHash, timingSafeEqual } from "node:crypto";

import { NextResponse, type NextRequest } from "next/server";

import { OUTSIDE_HOURS_BODY } from "@/lib/cron/business-hours";
import { isAnyStoreWithinOperatingWindow } from "@/lib/cron/guard";
import { watchFromFollowups } from "@/infra/super-admin/monitor";
import { runWhatsAppCron } from "@/infra/whatsapp/cron-run";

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
 * Retornos agendados, campanhas, lembretes e notas de TODAS as lojas com WhatsApp, cada uma no seu horário (+1h30) e
 * pelo próprio número. Chamar a cada ~5 min com `Authorization: Bearer ${CRON_SECRET}`. Sem CRON_SECRET a rota fica
 * desligada.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !authorized(request.headers.get("authorization"), secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  /* Nenhuma loja em horário (só cache): nem acorda o banco. */
  if (!(await isAnyStoreWithinOperatingWindow("whatsappFollowups"))) return NextResponse.json(OUTSIDE_HOURS_BODY);
  const summary = await runWhatsAppCron();
  await watchFromFollowups();
  return NextResponse.json({ ok: true, ...summary }, { headers: { "Cache-Control": "no-store" } });
}
