/** Pedidos que contam como venda do cliente: pagos/aceitos em diante (fora cancelados e aguardando pagamento). */
export const COUNTED_ORDER_STATUSES = ["RECEIVED", "PREPARING", "OUT_FOR_DELIVERY", "READY_FOR_PICKUP", "DELIVERED"] as const;

export const CUSTOMERS_PAGE_SIZE = 25;

export type OrderAggregate = { orders: number; totalCents: number; lastOrderAt: Date | null };

export type CustomerMetrics = {
  orders: number;
  totalSpentCents: number;
  /** Ticket médio em centavos (0 sem pedidos). */
  averageTicketCents: number;
  lastOrderAt: string | null;
  milesBalance: number;
};

/** Junta o agregado de pedidos e o saldo de milhas de um cliente (qualquer um pode faltar). */
export function buildCustomerMetrics(agg: OrderAggregate | undefined, miles: number | undefined): CustomerMetrics {
  const orders = agg?.orders ?? 0;
  const totalSpentCents = agg?.totalCents ?? 0;
  return {
    orders,
    totalSpentCents,
    averageTicketCents: orders > 0 ? Math.round(totalSpentCents / orders) : 0,
    lastOrderAt: agg?.lastOrderAt ? agg.lastOrderAt.toISOString() : null,
    milesBalance: Math.max(0, miles ?? 0),
  };
}

export type CustomerSearch = { digits: string; text: string };

/** Separa o que o usuário digitou em dígitos (telefone) e texto (nome); busca por telefone exige 3+ dígitos. */
export function parseCustomerSearch(raw: string): CustomerSearch {
  const text = raw.trim().slice(0, 60);
  const digits = text.replace(/\D/g, "");
  return { text, digits: digits.length >= 3 ? digits : "" };
}

/** Escapa curingas do LIKE para o termo digitado ser tratado como texto literal. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Página pedida (1-based) limitada a valores válidos; `total` define a última página. */
export function clampPage(raw: unknown, total: number, pageSize: number = CUSTOMERS_PAGE_SIZE): number {
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(n, lastPage);
}
