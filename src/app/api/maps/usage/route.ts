import { NextResponse, type NextRequest } from "next/server";

import { addMapTiles } from "@/infra/maps/usage";
import { enforceRateLimit } from "@/infra/security/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** O navegador informa quantos tiles da Esri carregou (lotes pequenos). Limitado por IP; o servidor ainda restringe o valor. */
export async function POST(request: NextRequest) {
  const limited = await enforceRateLimit(request, "maps:usage", 40, 60);
  if (limited) return limited;
  const body = (await request.json().catch(() => null)) as { tiles?: unknown } | null;
  await addMapTiles(body?.tiles).catch(() => undefined);
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
