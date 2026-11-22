export type LiveOrderStatus = { id: string; status: string; cancelReason: string | null };

/** Sobrepõe status/motivo de cancelamento (vindos do polling leve) aos pedidos carregados pelo servidor. */
export function applyLiveStatuses<T extends { id: string; status: string; cancelReason: string | null }>(
  orders: T[],
  live: LiveOrderStatus[],
): T[] {
  if (live.length === 0) return orders;
  const byId = new Map(live.map((l) => [l.id, l]));
  return orders.map((o) => {
    const l = byId.get(o.id);
    return l && (l.status !== o.status || l.cancelReason !== o.cancelReason)
      ? { ...o, status: l.status, cancelReason: l.cancelReason }
      : o;
  });
}

export function hasLiveChange(
  orders: { id: string; status: string; cancelReason: string | null }[],
  live: LiveOrderStatus[],
): boolean {
  return applyLiveStatuses(orders, live).some((o, i) => o !== orders[i]);
}
