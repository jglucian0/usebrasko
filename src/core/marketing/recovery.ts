/** Quanto tempo depois do lembrete de carrinho um pedido ainda conta como "recuperado" por ele. */
export const CART_ATTRIBUTION_WINDOW_MS = 24 * 60 * 60 * 1000;

export type CartReminder = { customerId: string; sentAt: Date };
export type RecoveryOrder = { id: string; customerId: string; createdAt: Date; totalCents: number };

/**
 * Pedidos recuperados pelo lembrete de carrinho: o cliente recebeu o lembrete e fez um pedido (real: pago ou aceito)
 * depois dele, dentro da janela. Cada pedido conta uma vez, mesmo que o cliente tenha recebido vários lembretes.
 */
export function attributeCartRecoveries(
  reminders: CartReminder[],
  orders: RecoveryOrder[],
  windowMs: number = CART_ATTRIBUTION_WINDOW_MS,
): RecoveryOrder[] {
  const byCustomer = new Map<string, number[]>();
  for (const r of reminders) {
    const list = byCustomer.get(r.customerId) ?? [];
    list.push(r.sentAt.getTime());
    byCustomer.set(r.customerId, list);
  }
  const seen = new Set<string>();
  const result: RecoveryOrder[] = [];
  for (const order of orders) {
    if (seen.has(order.id)) continue;
    const at = order.createdAt.getTime();
    const hit = (byCustomer.get(order.customerId) ?? []).some((sent) => at > sent && at - sent <= windowMs);
    if (hit) {
      seen.add(order.id);
      result.push(order);
    }
  }
  return result;
}
