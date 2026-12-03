import { eq } from "drizzle-orm";
import { type NextRequest } from "next/server";

import { defaultTenantSlug } from "@/core/tenant/default-tenant";
import { db } from "@/infra/db";
import { tenants } from "@/infra/db/schema";
import { tokenMatches } from "@/infra/payments/webhook-auth";
import { processAsaasWebhook } from "@/infra/payments/webhook-processor";
import { noteWebhookRefusal } from "@/infra/super-admin/webhook-refusal";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function defaultTenantId(): Promise<string | null> {
  const [row] = await db.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, defaultTenantSlug())).limit(1);
  return row?.id ?? null;
}

/**
 * Webhook do Asaas da conta do ambiente (loja original do operador): token único em ASAAS_WEBHOOK_TOKEN. Essa conta é só
 * da loja padrão, então o evento só enxerga os pagamentos DELA.
 */
export async function POST(request: NextRequest) {
  return processAsaasWebhook(request, async (req) => {
    const expected = process.env.ASAAS_WEBHOOK_TOKEN;
    const received = req.headers.get("asaas-access-token");
    if (expected && tokenMatches(received, expected)) {
      const tenantId = await defaultTenantId();
      /* Sem achar a loja padrão não há como limitar o escopo: erro (o Asaas tenta de novo), nunca "todas as lojas". */
      if (!tenantId) throw new Error("Loja padrão não encontrada.");
      return { tenantId };
    }
    if (expected && received) await noteWebhookRefusal("asaas");
    return null;
  });
}
