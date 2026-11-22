import type { AdminRole } from "../schemas/common";

/**
 * Cancelar um pedido já pago online deixa o dinheiro com a loja até alguém fazer o estorno no gateway:
 * por isso só o proprietário pode, e o cancelamento deixa um aviso de estorno na linha do tempo.
 * Devolve o motivo do bloqueio, ou null se o operador pode cancelar.
 */
export function cancelBlockedReason(role: AdminRole, paidOnline: boolean): string | null {
  if (paidOnline && role !== "OWNER") {
    return "Pedido já pago online: só o proprietário pode cancelar (é preciso estornar o pagamento).";
  }
  return null;
}
