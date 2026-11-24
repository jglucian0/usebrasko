import { ORDER_STATUS_LABELS } from "../orders/state-machine";
import type { DeliveryType, OrderStatus } from "../schemas/common";

type Shape = { status: OrderStatus; deliveryType: DeliveryType; courierId: string | null };

const inRoute = (o: Shape) => o.deliveryType === "DELIVERY" && o.status === "OUT_FOR_DELIVERY";

/** Pode assumir: entrega em rota e sem dono. (Espelha o WHERE atômico da action.) */
export const canClaim = (o: Shape): boolean => inRoute(o) && o.courierId === null;

/** Pode concluir: a entrega é dele e ainda está em rota. */
export const canComplete = (o: Shape, courierId: string): boolean => inRoute(o) && o.courierId === courierId;

/** Devolver à fila e registrar ocorrência valem só para a entrega dele em rota. */
export const canReleaseOrFail = canComplete;

/** Conteúdo do QR impresso na comanda (lido por parseOrderCode). */
export const orderCodePayload = (orderNumber: number): string => `PB:${orderNumber}`;

/** Código da comanda:"123", "#123" ou o conteúdo do QR ("PB:123") → número do pedido. */
export function parseOrderCode(raw: string): number | null {
  const m = /^(?:pb:)?#?\s*(\d{1,9})$/i.exec(raw.trim());
  if (!m) return null;
  const n = Number(m[1]);
  return n > 0 ? n : null;
}

export type ScanOutcome = { kind: "claim" | "already_mine"; message?: undefined } | { kind: "error"; message: string };

/**
 * O que fazer ao bipar a comanda: assumir (livre e em rota), confirmar (já é dele, ex.: atribuída no Despacho) ou explicar
 * o motivo real da recusa (inexistente, retirada, ainda em preparo, encerrada, ou com o nome de quem está com ela).
 */
export function scanOutcome(
  order: { orderNumber: number; status: OrderStatus; deliveryType: DeliveryType; courierId: string | null; courierName: string | null } | null,
  courierId: string,
  codeNumber: number,
): ScanOutcome {
  if (!order) return { kind: "error", message: `Pedido #${codeNumber} não encontrado. Confira o número da comanda.` };
  if (order.deliveryType !== "DELIVERY") return { kind: "error", message: `O pedido #${order.orderNumber} é retirada no balcão, não é entrega.` };
  if (order.status !== "OUT_FOR_DELIVERY") {
    return { kind: "error", message: `O pedido #${order.orderNumber} está "${ORDER_STATUS_LABELS[order.status]}": só dá para assumir quando ele estiver aguardando entrega.` };
  }
  if (order.courierId === courierId) return { kind: "already_mine" };
  if (order.courierId) return { kind: "error", message: `O pedido #${order.orderNumber} já está com ${order.courierName ?? "outro entregador"}.` };
  return { kind: "claim" };
}
