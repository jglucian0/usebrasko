export type SettledOrderRow = {
  courierId: string;
  courierName: string;
  settledAt: Date;
  orderNumber: number;
  feeCents: number;
  totalCents: number;
};

export type SettlementBatch = {
  /** courierId + instante do fechamento (um clique em "Marcar como acertado" grava o mesmo instante). */
  key: string;
  courierId: string;
  courierName: string;
  settledAt: string;
  orders: number;
  /** Soma das taxas de entrega (repasse do entregador). */
  feeCents: number;
  /** Soma dos totais dos pedidos. */
  totalCents: number;
  orderNumbers: number[];
};

/** Agrupa pedidos acertados em fechamentos (entregador + instante do acerto), do mais recente ao mais antigo. */
export function groupSettlementBatches(rows: readonly SettledOrderRow[]): SettlementBatch[] {
  const map = new Map<string, SettlementBatch>();
  for (const r of rows) {
    const at = r.settledAt.toISOString();
    const key = `${r.courierId}|${at}`;
    const batch = map.get(key) ?? {
      key,
      courierId: r.courierId,
      courierName: r.courierName,
      settledAt: at,
      orders: 0,
      feeCents: 0,
      totalCents: 0,
      orderNumbers: [],
    };
    batch.orders += 1;
    batch.feeCents += r.feeCents;
    batch.totalCents += r.totalCents;
    batch.orderNumbers.push(r.orderNumber);
    map.set(key, batch);
  }
  return [...map.values()]
    .map((b) => ({ ...b, orderNumbers: [...b.orderNumbers].sort((a, c) => a - c) }))
    .sort((a, b) => b.settledAt.localeCompare(a.settledAt) || a.courierName.localeCompare(b.courierName));
}
