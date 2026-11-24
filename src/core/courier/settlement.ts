import type { PaymentMethod } from "../schemas/common";

export type SettlementOrder = { totalCents: number; deliveryFeeCents: number; paymentMethod: PaymentMethod };

export type Settlement = {
  deliveries: number;
  /** Repasse do entregador: soma das taxas de entrega. */
  feesCents: number;
  /** Dinheiro recebido na rua (volta ao caixa da loja). */
  cashCents: number;
  /** Recebido na maquininha. */
  cardMachineCents: number;
  /** Pedidos já pagos online (nada a cobrar). */
  paidOnlineCents: number;
  cashToReturnCents: number;
  /** Taxas menos dinheiro que está com ele: positivo = loja paga ao entregador; negativo = entregador devolve. */
  netToCourierCents: number;
};

export type Balance = { kind: "RETURN" | "RECEIVE" | "EVEN"; cents: number };

/** Saldo líquido do acerto: dinheiro maior que as taxas = devolver ao caixa; taxas maiores = receber da loja. */
export function describeBalance(netToCourierCents: number): Balance {
  if (netToCourierCents < 0) return { kind: "RETURN", cents: -netToCourierCents };
  if (netToCourierCents > 0) return { kind: "RECEIVE", cents: netToCourierCents };
  return { kind: "EVEN", cents: 0 };
}

/** Uma entrega do extrato (para expandir o período e conferir pedido a pedido). */
export type SettlementLine = { orderNumber: number; feeCents: number; totalCents: number; paymentMethod: PaymentMethod };

/** Entrega do extrato com horário e status de acerto (lista do período). */
export type SettlementEntry = SettlementLine & { at: string; settled: boolean };

export type PeriodFooter = { kind: "RETURN" | "RECEIVE" | "SETTLED"; cents: number };

/** Totais de uma lista de entregas do extrato. */
export function summarizeLines(lines: readonly SettlementLine[]): Settlement {
  return calculateSettlement(lines.map((l) => ({ totalCents: l.totalCents, deliveryFeeCents: l.feeCents, paymentMethod: l.paymentMethod })));
}

/** Rodapé do período: só o que ainda não foi acertado entra no saldo; sem pendência (ou saldo zero) = tudo acertado. */
export function periodFooter(lines: readonly SettlementEntry[]): PeriodFooter {
  const open = lines.filter((l) => !l.settled);
  if (open.length === 0) return { kind: "SETTLED", cents: 0 };
  const b = describeBalance(summarizeLines(open).netToCourierCents);
  return b.kind === "EVEN" ? { kind: "SETTLED", cents: 0 } : { kind: b.kind, cents: b.cents };
}

/** Forma de pagamento curta para a lista. */
export function paymentShortLabel(method: PaymentMethod): string {
  return method === "CASH" ? "Dinheiro" : method === "CARD_ON_DELIVERY" ? "Maquininha" : "Online";
}

const brl = (cents: number) => `R$ ${(cents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** "#131 • R$ 7,00 taxa • R$ 58,98 maquininha" (online: "pago online", sem valor a cobrar). */
export function formatSettlementLine(line: SettlementLine): string {
  const parts = [`#${line.orderNumber}`, `${brl(line.feeCents)} taxa`];
  if (line.paymentMethod === "CASH") parts.push(`${brl(line.totalCents)} dinheiro`);
  else if (line.paymentMethod === "CARD_ON_DELIVERY") parts.push(`${brl(line.totalCents)} maquininha`);
  else parts.push("pago online");
  return parts.join(" • ");
}

/** Troco a devolver ao cliente: só existe quando ele pagará com nota maior que o total. */
export function calculateChange(totalCents: number, changeForCents: number | null): number | null {
  return changeForCents !== null && changeForCents > totalCents ? changeForCents - totalCents : null;
}

export function calculateSettlement(list: readonly SettlementOrder[]): Settlement {
  const s: Settlement = { deliveries: list.length, feesCents: 0, cashCents: 0, cardMachineCents: 0, paidOnlineCents: 0, cashToReturnCents: 0, netToCourierCents: 0 };
  for (const o of list) {
    s.feesCents += o.deliveryFeeCents;
    if (o.paymentMethod === "CASH") s.cashCents += o.totalCents;
    else if (o.paymentMethod === "CARD_ON_DELIVERY") s.cardMachineCents += o.totalCents;
    else s.paidOnlineCents += o.totalCents;
  }
  s.cashToReturnCents = s.cashCents;
  s.netToCourierCents = s.feesCents - s.cashCents;
  return s;
}
