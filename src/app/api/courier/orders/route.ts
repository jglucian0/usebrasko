import { NextResponse, type NextRequest } from "next/server";

import { getCourierSession } from "@/infra/auth/courier-session";
import { loadCourierBoard } from "@/infra/db/courier-orders";
import { OUTSIDE_HOURS_BODY } from "@/lib/cron/business-hours";
import { isJobWithinOperatingWindow } from "@/lib/cron/guard";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const noStore = { "Cache-Control": "no-store" };

/**
 * Consulta do app do entregador. `?sig=` é a assinatura da última fila que ele recebeu: se nada mudou a resposta é só
 * { unchanged: true } (uma leitura leve). Fora do expediente (+2 h, entregas do fim da noite) nem toca no banco.
 */
export async function GET(request: NextRequest) {
  if (!(await isJobWithinOperatingWindow("orderTracking"))) {
    return NextResponse.json({ ...OUTSIDE_HOURS_BODY, orders: [], deliveredToday: 0, signature: "idle" }, { headers: noStore });
  }
  const session = await getCourierSession();
  if (!session) return NextResponse.json({ error: "Não autorizado." }, { status: 401, headers: noStore });

  const sig = request.nextUrl.searchParams.get("sig");
  const board = await loadCourierBoard(session.tenantId, session.courierId, sig && /^[0-9a-f]{16}$/.test(sig) ? sig : null);
  return NextResponse.json(board ?? { unchanged: true }, { headers: noStore });
}
