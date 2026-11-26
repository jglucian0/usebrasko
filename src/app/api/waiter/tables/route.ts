import { NextResponse, type NextRequest } from "next/server";

import { getWaiterSession } from "@/infra/auth/waiter-session";
import { loadWaiterBoard } from "@/infra/tables/waiter-board";
import { OUTSIDE_HOURS_BODY } from "@/lib/cron/business-hours";
import { isJobWithinOperatingWindow } from "@/lib/cron/guard";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const noStore = { "Cache-Control": "no-store" };

/**
 * Consulta do app do garçom. `?sig=` é a assinatura do último quadro recebido: igual => só { unchanged: true }.
 * Fora do expediente (+2 h, o salão fecha depois da cozinha) nem toca no banco.
 */
export async function GET(request: NextRequest) {
  if (!(await isJobWithinOperatingWindow("orderTracking"))) {
    return NextResponse.json({ ...OUTSIDE_HOURS_BODY, tables: [], ready: [], enabled: true, signature: "idle" }, { headers: noStore });
  }
  const session = await getWaiterSession();
  if (!session) return NextResponse.json({ error: "Não autorizado." }, { status: 401, headers: noStore });

  const sig = request.nextUrl.searchParams.get("sig");
  const board = await loadWaiterBoard(session.tenantId, session.waiterId, sig && /^[0-9a-f]{16}$/.test(sig) ? sig : null);
  return NextResponse.json(board ?? { unchanged: true }, { headers: noStore });
}
