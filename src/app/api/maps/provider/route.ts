import { NextResponse } from "next/server";

import { resolveMapProvider } from "@/infra/maps/usage";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Qual mapa o navegador deve usar (satélite Esri enquanto houver orçamento; senão OSM). A chave só sai quando é Esri. */
export async function GET() {
  return NextResponse.json(await resolveMapProvider(), { headers: { "Cache-Control": "no-store" } });
}
