import { after } from "next/server";

import { checkRateLimit } from "@/infra/security/rate-limit";

import { expireAbandonedOrders } from "./expire-orders";

/**
 * Varredura de pedidos abandonados (> 30 min em AWAITING_PAYMENT) acionada pelo KDS aberto, no máximo
 * a cada 2 min por loja: não depende do plano de cron da hospedagem.
 */
export async function scheduleExpireSweep(tenantId: string): Promise<void> {
  const sweep = await checkRateLimit({ identifier: tenantId, route: "expire-sweep", limit: 1, windowSeconds: 120 });
  if (sweep.allowed) {
    after(() => expireAbandonedOrders({ tenantId }).catch(() => undefined));
  }
}
