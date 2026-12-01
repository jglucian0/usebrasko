import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { locatePlace } from "@/infra/address/locate-place";
import { getActiveAdminSession } from "@/infra/auth/active-session";
import { enforceRateLimit } from "@/infra/security/rate-limit";
import { parseQuery } from "@/infra/security/validate";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "no-store" };
const locateQuery = z.object({ address: z.string().max(200).default(""), city: z.string().max(80).default("") }).strict();

/** Localiza o endereço da loja dentro da cidade de atendimento (só painel: o middleware exige sessão em /api/admin). */
export async function GET(request: NextRequest) {
  /* Defesa em profundidade: a rota confere a sessão por conta própria, sem depender só do middleware. */
  if (!(await getActiveAdminSession())) return NextResponse.json({ error: "Não autorizado." }, { status: 401, headers: NO_STORE });

  const limited = await enforceRateLimit(request, "admin-locate", 30, 60);
  if (limited) return limited;

  const query = parseQuery(request.nextUrl.searchParams, locateQuery);
  if (query.error) return query.error;

  try {
    const place = await locatePlace(query.data.address, query.data.city);
    return NextResponse.json({ place }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "Não foi possível localizar agora. Tente de novo." }, { status: 502, headers: NO_STORE });
  }
}
