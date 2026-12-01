import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { searchCities } from "@/infra/address/city-search";
import { getActiveAdminSession } from "@/infra/auth/active-session";
import { enforceRateLimit } from "@/infra/security/rate-limit";
import { parseQuery } from "@/infra/security/validate";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "no-store" };
const cityQuery = z.object({ q: z.string().max(80).default("") }).strict();

/**
 * Busca de cidade para configurar a área de atendimento (só painel: o middleware exige sessão em /api/admin).
 * Devolve municípios brasileiros com o centro, para o mapa abrir na cidade certa.
 */
export async function GET(request: NextRequest) {
  /* Defesa em profundidade: a rota confere a sessão por conta própria, sem depender só do middleware. */
  if (!(await getActiveAdminSession())) return NextResponse.json({ error: "Não autorizado." }, { status: 401, headers: NO_STORE });

  const limited = await enforceRateLimit(request, "admin-cities", 40, 60);
  if (limited) return limited;

  const query = parseQuery(request.nextUrl.searchParams, cityQuery);
  if (query.error) return query.error;
  const q = query.data.q.trim();
  if (q.length < 2) return NextResponse.json({ results: [] }, { headers: NO_STORE });

  try {
    return NextResponse.json({ results: await searchCities(q) }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "Não foi possível buscar cidades agora. Tente de novo." }, { status: 502, headers: NO_STORE });
  }
}
