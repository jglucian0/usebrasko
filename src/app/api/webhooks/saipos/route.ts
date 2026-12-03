import { timingSafeEqual } from "node:crypto";

import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";

import { defaultTenantSlug } from "@/core/tenant/default-tenant";
import { db } from "@/infra/db";
import { tenants } from "@/infra/db/schema";
import { processSaiposWebhook, readSaiposSecret } from "@/infra/saipos/webhook";
import { noteWebhookRefusal } from "@/infra/super-admin/webhook-refusal";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Webhook de status do Saipos da LOJA PADRÃO (segredo no ambiente). As demais lojas usam
 * `/api/webhooks/saipos/{chave}`, gerado em Configurações → Integrações.
 * Eventos (docs Saipos): CONFIRMED, READY_TO_DELIVER, DISPATCHED, CONCLUDED, CANCELLED. Payload: { event, cod_store, order_id }.
 * A Saipos não documenta assinatura: cadastre a URL com o segredo na query (?secret=SAIPOS_WEBHOOK_SECRET). Também
 * aceita x-webhook-secret / Bearer.
 */
export async function POST(request: NextRequest) {
  const expected = process.env.SAIPOS_WEBHOOK_SECRET;
  if (!expected) return NextResponse.json({ error: "Webhook não configurado." }, { status: 503 });
  const a = Buffer.from(readSaiposSecret(request) ?? "");
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    if (a.length > 0) await noteWebhookRefusal("saipos");
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  return processSaiposWebhook(request, {
    storeId: process.env.SAIPOS_STORE_ID || null,
    tenantId: async () => {
      const [row] = await db.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, defaultTenantSlug())).limit(1);
      return row?.id ?? null;
    },
  });
}
