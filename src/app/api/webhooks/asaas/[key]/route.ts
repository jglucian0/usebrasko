import { type NextRequest } from "next/server";

import { processAsaasWebhook } from "@/infra/payments/webhook-processor";
import { authorizeTenantWebhook } from "@/infra/payments/webhook-tenant-auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Webhook do Asaas da conta de UMA loja (`/api/webhooks/asaas/<chave da loja>`). O evento só enxerga os pedidos dela. */
export async function POST(request: NextRequest) {
  return processAsaasWebhook(request, authorizeTenantWebhook);
}
