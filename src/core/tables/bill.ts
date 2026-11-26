/**
 * Conta de uma mesa. Tudo em centavos inteiros (nunca float). Pedido cancelado não entra.
 * A taxa de serviço incide só sobre os produtos; desconto de cupom não se aplica ao salão.
 */
export type BillOrder = {
  status: string;
  totalCents: number;
};

export type Bill = {
  /** Soma dos pedidos válidos (sem a taxa de serviço). */
  subtotalCents: number;
  serviceFeeCents: number;
  totalCents: number;
  /** Quantidade de pedidos considerados. */
  ordersCount: number;
};

/** Taxa de serviço em centavos, arredondada ao centavo mais próximo. `pct` em pontos percentuais inteiros. */
export function serviceFeeFor(subtotalCents: number, pct: number): number {
  if (pct <= 0 || subtotalCents <= 0) return 0;
  return Math.round((subtotalCents * pct) / 100);
}

export function calculateBill(
  orders: readonly BillOrder[],
  opts: { serviceFeePct: number; applyServiceFee: boolean },
): Bill {
  const valid = orders.filter((o) => o.status !== "CANCELED");
  const subtotalCents = valid.reduce((sum, o) => sum + o.totalCents, 0);
  const serviceFeeCents = opts.applyServiceFee ? serviceFeeFor(subtotalCents, opts.serviceFeePct) : 0;
  return {
    subtotalCents,
    serviceFeeCents,
    totalCents: subtotalCents + serviceFeeCents,
    ordersCount: valid.length,
  };
}

/**
 * Divide o total em `parts` partes iguais sem perder centavo: as primeiras partes levam o resto.
 * Ex.: 1000 em 3 -> [334, 333, 333]. A soma sempre fecha com o total.
 */
export function splitEvenly(totalCents: number, parts: number): number[] {
  const n = Math.max(1, Math.floor(parts));
  const base = Math.floor(totalCents / n);
  const rest = totalCents - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < rest ? 1 : 0));
}

export type BillPayment = {
  method: "CASH" | "CARD_ON_DELIVERY" | "PIX" | "CREDIT_CARD";
  amountCents: number;
};

export type PaymentCheck =
  | { ok: true; paidCents: number; changeCents: number }
  | { ok: false; reason: string; paidCents: number; missingCents: number };

/**
 * Confere se os pagamentos informados cobrem a conta. Só dinheiro pode passar do total (vira troco);
 * se o excedente for maior que o dinheiro recebido, a conta está inconsistente.
 */
export function checkPayments(totalCents: number, payments: readonly BillPayment[]): PaymentCheck {
  const paid = payments.reduce((sum, p) => sum + p.amountCents, 0);
  if (paid < totalCents) {
    return { ok: false, reason: "O valor recebido não cobre a conta.", paidCents: paid, missingCents: totalCents - paid };
  }
  const over = paid - totalCents;
  const cash = payments.filter((p) => p.method === "CASH").reduce((sum, p) => sum + p.amountCents, 0);
  if (over > cash) {
    return { ok: false, reason: "O valor recebido passa da conta (só dinheiro gera troco).", paidCents: paid, missingCents: 0 };
  }
  return { ok: true, paidCents: paid, changeCents: over };
}
