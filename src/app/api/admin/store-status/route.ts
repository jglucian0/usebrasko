import { NextResponse } from "next/server";

import { getAdminStoreStatus } from "@/actions/admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Leitura leve do status da loja para o switch da topbar (GET: nada de Server Action em polling). */
export async function GET() {
  const status = await getAdminStoreStatus();
  if (!status) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  return NextResponse.json(status, { headers: { "Cache-Control": "no-store" } });
}
