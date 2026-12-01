import { revalidateTag } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";

import { tokenMatches } from "@/infra/payments/webhook-auth";
import { CACHE_TAGS, revalidateStoreCache } from "@/lib/cache/cache-tags";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

/**
 * Invalida o cache público (cardápio, configuração das lojas, endereços). Serve para quando os dados foram gravados
 * DIRETO no banco, fora do painel (cargas pontuais, scripts): sem isto a vitrine só enxerga a mudança quando o cache
 * expira (até 4 h). Protegida pelo CRON_SECRET (Bearer); sem o segredo a rota fica desligada.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const header = request.headers.get("authorization");
  const received = header?.startsWith("Bearer ") ? header.slice(7) : null;
  if (!secret || !tokenMatches(received, secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  revalidateStoreCache(CACHE_TAGS.menu, CACHE_TAGS.storeConfig, CACHE_TAGS.deliveryRules);
  try {
    revalidateTag("tenant");
  } catch (error) {
    console.warn('[revalidate-cache] revalidateTag("tenant") falhou', error);
  }
  return NextResponse.json({ ok: true, tags: ["menu", "store-config", "delivery-rules", "tenant"] }, { headers: NO_STORE });
}
