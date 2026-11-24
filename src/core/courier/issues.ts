/** Motivos de não-entrega que o entregador escolhe na rua (um toque). */
export const DELIVERY_ISSUE_REASONS = ["ABSENT", "ADDRESS_NOT_FOUND", "PAYMENT_PROBLEM", "REFUSED", "NO_CONTACT", "OTHER"] as const;
export type DeliveryIssueReason = (typeof DELIVERY_ISSUE_REASONS)[number];

export const DELIVERY_ISSUE_LABELS: Record<DeliveryIssueReason, string> = {
  ABSENT: "Cliente ausente",
  ADDRESS_NOT_FOUND: "Endereço não localizado",
  PAYMENT_PROBLEM: "Problema no pagamento",
  REFUSED: "Cliente recusou o pedido",
  NO_CONTACT: "Cliente não atende o telefone",
  OTHER: "Outro problema na entrega",
};
