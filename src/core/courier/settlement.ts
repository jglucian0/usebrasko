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
