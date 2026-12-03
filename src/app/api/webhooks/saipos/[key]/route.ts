import { NextResponse, type NextRequest } from "next/server";

import { authorizeSaiposWebhook } from "@/infra/integrations/store";
import { processSaiposWebhook, readSaiposSecret } from "@/infra/saipos/webhook";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Webhook do Saipos de UMA loja: o evento só enxerga os pedidos dela. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ key: string }> }) {
  const store = await authorizeSaiposWebhook((await params).key, readSaiposSecret(request));
  if (!store) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  return processSaiposWebhook(request, { storeId: store.storeId, tenantId: async () => store.tenantId });
}
