import { NextResponse, type NextRequest } from "next/server";

import { previewQuickCoupon } from "@/infra/whatsapp/quick-coupon";
import { runForLinkToken } from "@/infra/whatsapp/web-scope";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Prévia do cupom no Cardápio Rápido. Autenticação = token assinado (HMAC) no corpo. */
export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Corpo inválido." }, { status: 400 });
  }
  const { status, body: payload } = await runForLinkToken((body as { token?: unknown } | null)?.token, () => previewQuickCoupon(body));
  return NextResponse.json(payload, { status, headers: { "Cache-Control": "no-store" } });
}
