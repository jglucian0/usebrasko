import { rematerializeOrderStock, syncOrderStock } from "@/infra/inventory/stock";

import { rematerializeOrderLedger, syncOrderLedger } from "./ledger";

/**
 * Hook único de pedido para os "livros" da loja: razão financeiro (receita/estorno) e estoque (baixa por ficha
 * técnica/estorno). Ambos são idempotentes e nunca lançam erro; rodam em paralelo.
 */
export async function syncOrderBooks(orderId: string): Promise<void> {
  await Promise.allSettled([syncOrderLedger(orderId), syncOrderStock(orderId)]);
}

/**
 * Pedido de salão editado (item cancelado/transferido): acerta razão e estoque do que JÁ foi lançado para o que o pedido
 * vale agora. Idempotente por evento e nunca lança erro. Pedido que ficou vazio e foi cancelado passa pelo hook normal.
 */
export async function resyncOrderBooksAfterEdit(orderId: string): Promise<void> {
  await Promise.allSettled([rematerializeOrderLedger(orderId), rematerializeOrderStock(orderId)]);
  await syncOrderBooks(orderId);
}
