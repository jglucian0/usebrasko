/**
 * Loja suspensa pelo operador (falta de pagamento): o cardápio continua visível e aparece FECHADO, nenhum pedido novo é
 * criado, a assistente e os agendadores não falam por ela. Pagamentos em andamento continuam sendo baixados.
 */
import { eq } from "drizzle-orm";

import { db } from "@/infra/db";
import { tenants } from "@/infra/db/schema";

export const SUSPENDED_ORDER_ERROR = "A loja está fechada no momento.";

export async function isTenantSuspended(tenantId: string): Promise<boolean> {
  const [row] = await db.select({ status: tenants.status }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  return row?.status === "SUSPENDED";
}
