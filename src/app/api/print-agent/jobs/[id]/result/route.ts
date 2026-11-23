import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { authenticateAgent, reportPrintResult } from "@/infra/printing/agent";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const bodySchema = z.object({ ok: z.boolean(), error: z.string().max(500).nullish() });

/** O agente informa se imprimiu a comanda. Falha volta para a fila até esgotar as tentativas. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const agent = await authenticateAgent(request.headers.get("authorization"));
  if (!agent) return NextResponse.json({ error: "Chave inválida." }, { status: 401 });

  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Comanda inválida." }, { status: 400 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Corpo inválido." }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Corpo inválido." }, { status: 400 });

  const found = await reportPrintResult(agent.tenantId, id, parsed.data.ok, parsed.data.error ?? null);
  return NextResponse.json({ ok: found }, { status: found ? 200 : 404, headers: { "Cache-Control": "no-store" } });
}
