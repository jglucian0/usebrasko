import { NextResponse, type NextRequest } from "next/server";

import { OUTSIDE_HOURS_BODY } from "@/lib/cron/business-hours";
import { isJobWithinOperatingWindow } from "@/lib/cron/guard";
import { authenticateAgent, claimPrintJobs, enqueueDuePrintJobs, touchAgent } from "@/infra/printing/agent";
import { loadStoreSettings } from "@/infra/db/store-settings";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const noStore = { "Cache-Control": "no-store" };

/**
 * Consulta do agente de impressão da loja (a cada poucos segundos): enfileira as comandas que a regra manda imprimir
 * e entrega as pendentes. Autenticada pela chave do agente. Fora do expediente responde "idle" SEM tocar no banco
 * (o Neon dorme e o agente espera mais entre as consultas).
 */
export async function GET(request: NextRequest) {
  if (!(await isJobWithinOperatingWindow("printAgent"))) {
    return NextResponse.json({ ...OUTSIDE_HOURS_BODY, status: "idle", pollSeconds: 120 }, { headers: noStore });
  }
  const agent = await authenticateAgent(request.headers.get("authorization"));
  if (!agent) return NextResponse.json({ error: "Chave inválida." }, { status: 401, headers: noStore });

  await touchAgent(agent.tenantId);
  const settings = await loadStoreSettings(agent.tenantId);
  if (!settings) return NextResponse.json({ status: "ok", jobs: [], pollSeconds: 10 }, { headers: noStore });

  await enqueueDuePrintJobs(agent.tenantId, settings.printSettings);
  const jobs = await claimPrintJobs(agent.tenantId, settings.printSettings.copies);
  return NextResponse.json({ status: "ok", jobs, pollSeconds: 4 }, { headers: noStore });
}
