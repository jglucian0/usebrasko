import { and, count, eq, inArray } from "drizzle-orm";

import { db } from "@/infra/db";
import { orders } from "@/infra/db/schema";

/** Pedidos pagos na entrega (sem cobrança online) que um cliente pode ter em andamento ao mesmo tempo. */
export const MAX_OPEN_OFFLINE_ORDERS = 3;

const OPEN_STATUSES = ["RECEIVED", "PREPARING", "OUT_FOR_DELIVERY", "READY_FOR_PICKUP"] as const;

/**
 * Pagar na entrega não passa por nenhuma barreira de pagamento: sem teto, uma conta verificada despeja dezenas de
 * pedidos falsos na cozinha. Devolve a mensagem de recusa, ou null se pode seguir.
 */
export async function openOfflineOrdersLimitError(tenantId: string, customerId: string): Promise<string | null> {
  const [row] = await db
    .select({ n: count() })
    .from(orders)
    .where(
      and(
        eq(orders.tenantId, tenantId),
        eq(orders.customerId, customerId),
        inArray(orders.paymentMethod, ["CASH", "CARD_ON_DELIVERY"]),
        inArray(orders.status, [...OPEN_STATUSES]),
      ),
    );
  return (row?.n ?? 0) >= MAX_OPEN_OFFLINE_ORDERS
    ? "Você já tem pedidos em andamento pagos na entrega. Aguarde a entrega ou pague online (Pix/cartão)."
    : null;
}
