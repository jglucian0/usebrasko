"use client";

import { Printer, X } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { TicketQr } from "@/components/admin/ticket-qr";
import { Button } from "@/components/ui/button";
import { orderCodePayload } from "@/core/courier/status";
import type { PaymentMethod } from "@/core/schemas/common";
import type { AdminOrderView } from "@/infra/db/admin-orders";
import {
  chargeMethodLabel,
  formatCep,
  isPaidOnline,
  parseTicketNotes,
  stripTableTag,
  ticketForecast,
  ticketNeighborhood,
  ticketPaymentLabel,
} from "@/lib/order-ticket-format";
import { formatCents, formatPhone } from "@/lib/utils";

export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  PIX: "PIX",
  CREDIT_CARD: "Cartão online",
  CARD_ON_DELIVERY: "Cartão na entrega",
  CASH: "Dinheiro",
};

export type PaperWidth = 58 | 80;

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  });
}

/** Corpo da comanda (papel térmico). Usado na visualização, na impressão manual e na impressão automática. */
export function OrderTicketPaper({
  order,
  storeName,
  storePhone = null,
  etaMinutes = 40,
  width,
  notice = null,
}: {
  order: AdminOrderView;
  storeName: string;
  storePhone?: string | null;
  etaMinutes?: number;
  width: PaperWidth;
  /** Faixa de destaque no topo (ex.: contingência quando o Saipos não recebeu o pedido). */
  notice?: string | null;
}) {
  const address = order.addressSnapshot;
  const isDelivery = order.deliveryType === "DELIVERY";
  const isDineIn = order.deliveryType === "DINE_IN";
  const change =
    order.paymentMethod === "CASH" && order.changeForCents && order.changeForCents > order.totalCents
      ? order.changeForCents - order.totalCents
      : null;
  const { obs, itemNotes, onsiteCard } = parseTicketNotes(isDineIn ? stripTableTag(order.notes) : order.notes, order.items);
  const neighborhood = address ? ticketNeighborhood(address) : null;
  const paidOnline = isPaidOnline(order.paymentMethod);
  const chargeWhere = isDelivery ? "ENTREGA" : "RETIRADA";
  const cep = formatCep(address?.postalCode);
  const totalItems = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const storePhoneText = storePhone ? formatPhone(storePhone.replace(/^55/, "")) : null;

  return (
    <article
      className="ticket-paper mx-auto bg-white p-2 font-mono text-[12px] leading-snug text-black"
      style={{ width: `${width}mm` }}
    >
      {notice ? (
        <p className="mb-2 border-2 border-black bg-black px-1 py-1 text-center text-[11px] font-extrabold uppercase text-white [-webkit-print-color-adjust:exact] [print-color-adjust:exact]">
          {notice}
        </p>
      ) : null}
      <header className="border-b border-dashed border-black pb-2 text-center">
        <p className="text-sm font-bold uppercase">{storeName}</p>
        {storePhoneText ? <p className="text-xs">Tel: {storePhoneText}</p> : null}
        <p className="mt-1 text-2xl font-extrabold">PEDIDO #{order.orderNumber}</p>
        <p>{formatTime(order.createdAt)}</p>
        {isDineIn ? null : <p className="font-bold">Previsão: {ticketForecast(order.createdAt, etaMinutes)}</p>}
        <p className={isDineIn ? "mt-1 inline-block border-2 border-black bg-black px-3 text-3xl font-extrabold text-white [-webkit-print-color-adjust:exact] [print-color-adjust:exact]" : "mt-1 inline-block border-2 border-black px-2 text-base font-extrabold"}>
          {isDineIn ? `MESA ${order.tableLabel ?? ""}`.trim() : isDelivery ? "ENTREGA" : "RETIRADA"}
        </p>
        {isDelivery ? <TicketQr value={orderCodePayload(order.orderNumber)} label={`COD. ENTREGADOR: ${order.orderNumber}`} /> : null}
      </header>

      <section className="border-b border-dashed border-black py-2">
        {isDineIn ? (
          <p className="font-bold">{order.waiterName ? `Garçom: ${order.waiterName}` : "Sem garçom atribuído"}</p>
        ) : (
          <>
            <p className="font-bold">{order.customerName}</p>
            <p>{formatPhone(order.customerPhone)}</p>
            {order.customerOrderNumber <= 1 ? (
              <p className="mt-1 border border-black px-1 text-center font-extrabold">[ 1º PEDIDO NA LOJA ]</p>
            ) : (
              <p className="text-xs">Cliente recorrente ({order.customerOrderNumber} pedidos)</p>
            )}
          </>
        )}
        {isDelivery && address ? (
          <div className="mt-1">
            <p className="font-bold">
              {address.street}, {address.number}
            </p>
            {address.complement ? <p className="font-bold">Compl.: {address.complement}</p> : null}
            {address.reference ? <p className="font-bold">Ref.: {address.reference}</p> : null}
            {neighborhood || cep ? (
              <p>
                {neighborhood ? `Bairro: ${neighborhood}` : ""}
                {neighborhood && cep ? " - " : ""}
                {cep ? `CEP ${cep}` : ""}
              </p>
            ) : null}
          </div>
        ) : null}
      </section>

      <section className="border-b border-dashed border-black py-2">
        <ul className="space-y-1.5">
          {order.items.map((item, index) => (
            <li key={`${item.name}-${index}`}>
              <p className="flex justify-between gap-2 font-bold">
                <span className="min-w-0 [overflow-wrap:break-word]">
                  {item.quantity}x {item.name}
                </span>
                <span className="shrink-0">{formatCents(item.totalItemCents)}</span>
              </p>
              {item.addons.map((addon, i) => (
                <p key={`${addon.name}-${i}`} className="pl-3">
                  <span className="font-extrabold">+</span> {addon.quantity > 1 ? `${addon.quantity}x ` : ""}
                  {addon.name}
                </p>
              ))}
              {(itemNotes.get(index) ?? []).map((note, i) => (
                <p key={`note-${i}`} className="pl-3 font-bold">
                  <span className="font-extrabold">+</span> Obs: {note}
                </p>
              ))}
            </li>
          ))}
        </ul>
        <p className="mt-2 border-t border-black pt-1 text-center font-extrabold">Quantidade de itens: {totalItems}</p>
      </section>

      {obs ? (
        <section className="border-b border-dashed border-black py-2">
          <p className="whitespace-pre-line bg-black px-2 py-1 font-bold uppercase text-white [-webkit-print-color-adjust:exact] [print-color-adjust:exact]">OBS: {obs}</p>
        </section>
      ) : null}

      <section className="space-y-0.5 py-2">
        <p className="flex justify-between">
          <span>Subtotal</span>
          <span>{formatCents(order.subtotalCents)}</span>
        </p>
        {order.discountCents > 0 ? (
          <p className="flex justify-between">
            <span>Desconto (-)</span>
            <span>-{formatCents(order.discountCents)}</span>
          </p>
        ) : null}
        {isDelivery ? (
          <p className="flex justify-between">
            <span>Taxa de entrega (+)</span>
            <span>{formatCents(order.deliveryFeeCents)}</span>
          </p>
        ) : null}
        <p className="flex justify-between text-base font-extrabold">
          <span>TOTAL (=)</span>
          <span>{formatCents(order.totalCents)}</span>
        </p>
        <p className="pt-1 font-bold">
          Pagamento: {ticketPaymentLabel(order.paymentMethod, order.deliveryType, onsiteCard)}
        </p>
        <p className="mt-1 border-2 border-black px-2 py-1 text-center text-sm font-extrabold">
          {isDineIn
            ? "[ CONTA ABERTA NA MESA - COBRAR NO FECHAMENTO ]"
            : paidOnline
              ? "[ JÁ PAGO ONLINE - NÃO COBRAR ]"
              : `[ COBRAR NA ${chargeWhere}: ${formatCents(order.totalCents)} - ${chargeMethodLabel(order.paymentMethod, onsiteCard)} ]`}
        </p>
        {!isDineIn && order.paymentMethod === "CASH" ? (
          order.changeForCents ? (
            <p className="text-center font-bold">
              Troco para {formatCents(order.changeForCents)}
              {change ? ` | Levar ${formatCents(change)}` : ""}
            </p>
          ) : (
            <p className="text-center font-bold">Sem troco</p>
          )
        ) : null}
      </section>

      <p className="border-t border-dashed border-black pt-2 text-center text-[10px]">Obrigado pela preferência!</p>
    </article>
  );
}

/**
 * Visualização da comanda para impressora térmica (58mm/80mm).
 * Renderizada em um portal no <body>; as regras `@media print` de globals.css
 * escondem todo o resto da página e o fundo escuro durante a impressão.
 */
export function OrderTicketDialog({
  order,
  storeName,
  storePhone = null,
  etaMinutes = 40,
  onClose,
  onPrint,
}: {
  order: AdminOrderView;
  storeName: string;
  storePhone?: string | null;
  /** Tempo médio da loja (min) para a "Previsão". */
  etaMinutes?: number;
  onClose: () => void;
  /** Chamado ao clicar em Imprimir (ex.: marcar o pedido como impresso para a automática não repetir). */
  onPrint?: () => void;
}) {
  const [width, setWidth] = useState<PaperWidth>(80);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    try {
      const saved = Number(window.localStorage.getItem("kds:paper-width"));
      if (saved === 58 || saved === 80) setWidth(saved);
    } catch {
      /* armazenamento indisponível: segue com o padrão */
    }
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  function chooseWidth(next: PaperWidth) {
    setWidth(next);
    try {
      window.localStorage.setItem("kds:paper-width", String(next));
    } catch {
      /* ignora */
    }
  }

  if (!mounted) return null;

  return createPortal(
    <div className="ticket-print-root admin-light pointer-events-auto fixed inset-0 z-[100] flex flex-col bg-black/80">
      {/* Tamanho do papel enviado ao driver da impressora */}
      <style>{`@media print { @page { size: ${width}mm auto; margin: 0; } }`}</style>

      <div className="ticket-no-print flex flex-wrap items-center justify-between gap-3 border-b border-border bg-background p-3">
        <div className="flex items-center gap-2">
          <span className="text-sm font-bold">Comanda #{order.orderNumber}</span>
          <div className="flex overflow-hidden rounded-lg border border-border text-sm font-semibold">
            {([58, 80] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => chooseWidth(w)}
                className={w === width ? "bg-brand px-3 py-1.5 text-brand-fg" : "px-3 py-1.5 text-muted hover:bg-surface-2"}
              >
                {w}mm
              </button>
            ))}
          </div>
        </div>
        <div className="flex gap-2">
          <Button
            size="sm"
            onClick={() => {
              onPrint?.();
              window.print();
            }}
          >
            <Printer className="h-4 w-4" /> Imprimir
          </Button>
          <Button size="sm" variant="outline" onClick={onClose}>
            <X className="h-4 w-4" /> Fechar
          </Button>
        </div>
      </div>

      <div className="flex-1 overflow-auto p-4">
        <OrderTicketPaper order={order} storeName={storeName} storePhone={storePhone} etaMinutes={etaMinutes} width={width} />
      </div>
    </div>,
    document.body,
  );
}
