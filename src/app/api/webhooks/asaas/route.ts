import { type NextRequest } from "next/server";

import { processAsaasWebhook } from "@/infra/payments/webhook-processor";
import { tokenMatches } from "@/infra/payments/webhook-auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Webhook do Asaas da conta do ambiente (loja original do operador): token único em ASAAS_WEBHOOK_TOKEN. */
export async function POST(request: NextRequest) {
  return processAsaasWebhook(request, async (req) => {
    const expected = process.env.ASAAS_WEBHOOK_TOKEN;
    return expected && tokenMatches(req.headers.get("asaas-access-token"), expected) ? {} : null;
  });
}
