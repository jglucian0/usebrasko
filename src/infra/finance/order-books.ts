import { syncOrderStock } from "@/infra/inventory/stock";

import { syncOrderLedger } from "./ledger";

/**
 * Hook único de pedido para os "livros" da loja: razão financeiro (receita/estorno) e estoque (baixa por ficha
 * técnica/estorno). Ambos são idempotentes e nunca lançam erro; rodam em paralelo.
 */
export async function syncOrderBooks(orderId: string): Promise<void> {
  await Promise.allSettled([syncOrderLedger(orderId), syncOrderStock(orderId)]);
}
