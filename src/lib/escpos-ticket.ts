import type { AdminOrderView } from "@/infra/db/admin-orders";

import { orderCodePayload } from "@/core/courier/status";

import { EscPos,type Codepage } from "./escpos";
import {
  chargeMethodLabel,
  formatCep,
  isPaidOnline,
  parseTicketNotes,
  stripTableTag,
  ticketForecast,
  ticketNeighborhood,
  ticketPaymentLabel,
} from "./order-ticket-format";
import { formatCents, formatPhone } from "./utils";

export type TicketEscPosOptions = {
  storeName: string;
  storePhone?: string | null;
  etaMinutes?: number;
  /** 58 mm = 32 colunas; 80 mm = 48 colunas. */
  paperWidth: 58 | 80;
  codepage: Codepage;
  /** Faixa de destaque no topo (contingência do Saipos, teste). */
  notice?: string | null;
};

export const columnsFor = (paperWidth: 58 | 80): number => (paperWidth === 58 ? 32 : 48);

/** Quebra o texto em linhas de no máximo `width` colunas, sem cortar palavra (palavra maior que a linha é partida). */
export function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let current = "";
    for (let word of paragraph.split(/\s+/).filter(Boolean)) {
      while (word.length > width) {
        if (current) {
          lines.push(current);
          current = "";
        }
        lines.push(word.slice(0, width));
        word = word.slice(width);
      }
      if (!current) current = word;
      else if (current.length + 1 + word.length <= width) current += ` ${word}`;
      else {
        lines.push(current);
        current = word;
      }
    }
    lines.push(current);
  }
  return lines.length ? lines : [""];
}

/** "esquerda ........ direita" na largura da linha; se não couber, o texto da esquerda quebra e o valor desce junto. */
export function twoColumns(left: string, right: string, width: number): string[] {
  const room = width - right.length - 1;
  if (room >= 8) {
    const parts = wrap(left, room);
    const last = parts.length - 1;
    return parts.map((part, i) => (i === last ? part.padEnd(width - right.length) + right : part));
  }
  return [...wrap(left, width), right.padStart(width)];
}

const when = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

/** A comanda em ESC/POS: mesmo conteúdo da que sai pelo navegador, em texto puro e já com o corte. */
export function buildTicketEscPos(order: AdminOrderView, options: TicketEscPosOptions): Uint8Array {
  const cols = columnsFor(options.paperWidth);
  const p = new EscPos(options.codepage);
  const rule = "-".repeat(cols);
  const address = order.addressSnapshot;
  const isDelivery = order.deliveryType === "DELIVERY";
  const isDineIn = order.deliveryType === "DINE_IN";
  const { obs, itemNotes, onsiteCard } = parseTicketNotes(isDineIn ? stripTableTag(order.notes) : order.notes, order.items);
  const neighborhood = address ? ticketNeighborhood(address) : null;
  const cep = formatCep(address?.postalCode);
  const paidOnline = isPaidOnline(order.paymentMethod);
  const totalItems = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const change =
    order.paymentMethod === "CASH" && order.changeForCents && order.changeForCents > order.totalCents
      ? order.changeForCents - order.totalCents
      : null;

  if (options.notice) {
    p.align("center").invert(true).bold(true);
    for (const l of wrap(options.notice.toUpperCase(), cols - 2)) p.line(` ${l} `);
    p.invert(false).bold(false).feed(1);
  }

  p.align("center").bold(true).size(1, 2);
  for (const l of wrap(options.storeName.toUpperCase(), cols)) p.line(l);
  p.size(1, 1).bold(false);
  if (options.storePhone) p.line(`Tel: ${formatPhone(options.storePhone.replace(/^55/, ""))}`);
  p.size(2, 2).bold(true).line(`PEDIDO #${order.orderNumber}`).size(1, 1).bold(false);
  p.line(when(order.createdAt));
  if (!isDineIn) p.bold(true).line(`Previsão: ${ticketForecast(order.createdAt, options.etaMinutes ?? 40)}`).bold(false);
  if (isDineIn) {
    p.size(2, 2).invert(true).bold(true).line(` MESA ${order.tableLabel ?? ""} `.replace(/\s+/g, " ")).size(1, 1).invert(false).bold(false);
  } else {
    p.invert(true).bold(true).line(` ${isDelivery ? "ENTREGA" : "RETIRADA"} `).invert(false).bold(false);
  }
  p.align("left").line(rule);

  if (isDineIn) {
    // Pedido de salão: não há cliente a identificar; o garçom que atende é o que importa.
    p.bold(true).line(order.waiterName ? `Garçom: ${order.waiterName}` : "Sem garçom atribuído").bold(false);
  } else {
    p.bold(true);
    for (const l of wrap(order.customerName, cols)) p.line(l);
    p.bold(false).line(formatPhone(order.customerPhone));
    if (order.customerOrderNumber <= 1) p.align("center").bold(true).line("[ 1o PEDIDO NA LOJA ]").bold(false).align("left");
    else p.line(`Cliente recorrente (${order.customerOrderNumber} pedidos)`);
  }
  if (isDelivery && address) {
    p.bold(true);
    for (const l of wrap(`${address.street}, ${address.number}`, cols)) p.line(l);
    if (address.complement) for (const l of wrap(`Compl.: ${address.complement}`, cols)) p.line(l);
    if (address.reference) for (const l of wrap(`Ref.: ${address.reference}`, cols)) p.line(l);
    p.bold(false);
    const place = [neighborhood ? `Bairro: ${neighborhood}` : "", cep ? `CEP ${cep}` : ""].filter(Boolean).join(" - ");
    if (place) for (const l of wrap(place, cols)) p.line(l);
  }
  p.line(rule);

  order.items.forEach((item, index) => {
    p.bold(true);
    for (const l of twoColumns(`${item.quantity}x ${item.name}`, formatCents(item.totalItemCents), cols)) p.line(l);
    p.bold(false);
    for (const addon of item.addons) {
      for (const l of wrap(`+ ${addon.quantity > 1 ? `${addon.quantity}x ` : ""}${addon.name}`, cols - 2)) p.line(`  ${l}`);
    }
    for (const note of itemNotes.get(index) ?? []) {
      p.bold(true);
      for (const l of wrap(`+ Obs: ${note}`, cols - 2)) p.line(`  ${l}`);
      p.bold(false);
    }
  });
  p.bold(true).align("center").line(`Quantidade de itens: ${totalItems}`).bold(false).align("left").line(rule);

  if (obs) {
    p.invert(true).bold(true);
    for (const l of wrap(`OBS: ${obs}`.toUpperCase(), cols - 2)) p.line(` ${l} `);
    p.invert(false).bold(false).line(rule);
  }

  for (const l of twoColumns("Subtotal", formatCents(order.subtotalCents), cols)) p.line(l);
  if (order.discountCents > 0) for (const l of twoColumns("Desconto (-)", `-${formatCents(order.discountCents)}`, cols)) p.line(l);
  if (isDelivery) for (const l of twoColumns("Taxa de entrega (+)", formatCents(order.deliveryFeeCents), cols)) p.line(l);
  p.bold(true);
  for (const l of twoColumns("TOTAL (=)", formatCents(order.totalCents), cols)) p.line(l);
  p.bold(false);
  for (const l of wrap(`Pagamento: ${ticketPaymentLabel(order.paymentMethod, order.deliveryType, onsiteCard)}`, cols)) p.line(l);

  p.feed(1).align("center").bold(true).invert(true);
  const charge = isDineIn
    ? "CONTA ABERTA NA MESA - COBRAR NO FECHAMENTO"
    : paidOnline
      ? "JÁ PAGO ONLINE - NÃO COBRAR"
      : `COBRAR NA ${isDelivery ? "ENTREGA" : "RETIRADA"}: ${formatCents(order.totalCents)} - ${chargeMethodLabel(order.paymentMethod, onsiteCard)}`;
  for (const l of wrap(charge, cols - 2)) p.line(` ${l} `);
  p.invert(false);
  if (!isDineIn && order.paymentMethod === "CASH") {
    if (order.changeForCents) {
      for (const l of wrap(`Troco para ${formatCents(order.changeForCents)}${change ? ` | Levar ${formatCents(change)}` : ""}`, cols)) p.line(l);
    } else p.line("Sem troco");
  }
  if (isDelivery) {
    // QR e código curto: o entregador "bipa" a comanda no app para assumir a entrega.
    p.feed(1).align("center").qr(orderCodePayload(order.orderNumber), options.paperWidth === 58 ? 5 : 6);
    p.bold(true).line(`COD. ENTREGADOR: ${order.orderNumber}`).bold(false);
  }
  p.bold(false).feed(1).line("Obrigado pela preferência!");

  return p.cut().bytes();
}
