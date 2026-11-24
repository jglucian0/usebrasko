import { calculateChange } from "@/core/courier/settlement";
import type { AdminOrderView } from "@/infra/db/admin-orders";

import { chargeMethodLabel, formatCep, isPaidOnline, parseTicketNotes, ticketNeighborhood, ticketPaymentLabel } from "./order-ticket-format";

/**
 * O que o entregador vê de uma entrega. É de propósito um recorte: sem CPF, sem valores de subtotal/desconto/taxa, sem
 * dados de outros pedidos. Só o necessário para achar o endereço, conferir a sacola e cobrar certo.
 */
export type CourierOrderView = {
  id: string;
  orderNumber: number;
  /** A entrega já está com este entregador. */
  mine: boolean;
  /** Quando ficou pronta para sair (para a fila mostrar há quanto tempo espera). */
  readySince: string;
  customerName: string;
  customerPhone: string;
  address: { line: string; complement: string | null; reference: string | null; neighborhood: string | null; cep: string | null } | null;
  items: { quantity: number; name: string; addons: string[] }[];
  /** Observação do cliente (já sem as linhas técnicas do checkout). */
  obs: string | null;
  payment: {
    paidOnline: boolean;
    /** "PIX Online", "Dinheiro", "Cartão de Débito na entrega"... */
    label: string;
    /** Quanto o entregador deve receber do cliente (0 se já foi pago online). */
    collectCents: number;
    /** Na máquina: "DÉBITO"/"CRÉDITO"; em dinheiro: "DINHEIRO". */
    collectMethod: string | null;
    /** Dinheiro: o cliente pagará com esta nota (null = sem troco) e o troco a levar. */
    changeForCents: number | null;
    changeBackCents: number | null;
  };
  mapsUrl: string | null;
  wazeUrl: string | null;
  /** Ponto confirmado do endereço (null = sem coordenada; a rota cai para o endereço escrito). */
  lat: number | null;
  lon: number | null;
  /** Endereço em texto para busca no Waze quando não há coordenada. */
  addressText: string | null;
  /** Taxa de entrega do pedido (repasse do entregador). */
  feeCents: number;
  /** Ocorrência registrada na rua (a entrega voltou à fila). */
  issue: string | null;
};

/** Link de rota. Com o ponto confirmado (lat/lon) a rota é exata; senão usa o endereço escrito. */
export function routeUrls(
  address: { street: string; number: string; neighborhood: string | null; city?: string | null } | null,
  latitude: number | null,
  longitude: number | null,
): { mapsUrl: string | null; wazeUrl: string | null } {
  if (latitude !== null && longitude !== null) {
    return {
      mapsUrl: `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}&travelmode=driving`,
      wazeUrl: `https://waze.com/ul?ll=${latitude},${longitude}&navigate=yes`,
    };
  }
  if (!address) return { mapsUrl: null, wazeUrl: null };
  const text = [address.street, address.number, address.neighborhood, address.city ?? "Maringá", "PR"].filter(Boolean).join(", ");
  return {
    mapsUrl: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(text)}&travelmode=driving`,
    wazeUrl: `https://waze.com/ul?q=${encodeURIComponent(text)}&navigate=yes`,
  };
}

export function toCourierOrder(order: AdminOrderView, courierId: string): CourierOrderView {
  const { obs, onsiteCard } = parseTicketNotes(order.notes, order.items);
  const paidOnline = isPaidOnline(order.paymentMethod);
  const a = order.addressSnapshot;
  const change = order.paymentMethod === "CASH" ? calculateChange(order.totalCents, order.changeForCents) : null;
  const { mapsUrl, wazeUrl } = routeUrls(
    a ? { street: a.street, number: a.number, neighborhood: ticketNeighborhood(a), city: a.city ?? null } : null,
    order.latitude,
    order.longitude,
  );

  return {
    id: order.id,
    orderNumber: order.orderNumber,
    mine: order.courierId === courierId,
    readySince: order.updatedAt,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    address: a
      ? {
          line: `${a.street}, ${a.number}`,
          complement: a.complement ?? null,
          reference: a.reference ?? null,
          neighborhood: ticketNeighborhood(a),
          cep: formatCep(a.postalCode),
        }
      : null,
    items: order.items.map((i) => ({
      quantity: i.quantity,
      name: i.name,
      addons: i.addons.map((x) => `${x.quantity > 1 ? `${x.quantity}x ` : ""}${x.name}`),
    })),
    obs,
    payment: {
      paidOnline,
      label: ticketPaymentLabel(order.paymentMethod, order.deliveryType, onsiteCard),
      collectCents: paidOnline ? 0 : order.totalCents,
      collectMethod: paidOnline ? null : chargeMethodLabel(order.paymentMethod, onsiteCard),
      changeForCents: order.paymentMethod === "CASH" ? (order.changeForCents ?? null) : null,
      changeBackCents: change,
    },
    mapsUrl,
    wazeUrl,
    lat: order.latitude,
    lon: order.longitude,
    addressText: a ? [a.street, a.number, ticketNeighborhood(a), a.city ?? "Maringá", "PR"].filter(Boolean).join(", ") : null,
    feeCents: order.deliveryFeeCents,
    issue: order.deliveryIssue,
  };
}
