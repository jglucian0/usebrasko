/** Avisos de pedido enviados pelo WhatsApp. Regra PURA: o envio e o simulador do operador usam os mesmos textos. */
import { formatCents } from "../../lib/utils";

export type OrderVoice = {
  /** "na chapa", "no forno", "em preparo". */
  cooking: string;
  /** "em {loja}" (ou a forma própria da loja de marca própria, "no {loja}"). */
  at: string;
  storeName: string;
};

const label = (n: number) => `#${n}`;

export function paymentConfirmedText(order: { orderNumber: number; delivery: boolean }, voice: OrderVoice): string {
  const next = order.delivery ? "Avisaremos quando sair para entrega!" : "Avisaremos quando estiver pronto para retirada!";
  return `Pagamento confirmado! ✅ Seu pedido ${label(order.orderNumber)} já está ${voice.cooking} ${voice.at}. ${next}`;
}

export function offlineOrderPlacedText(
  order: { orderNumber: number; delivery: boolean; paymentMethod: string; changeForCents: number | null; totalCents: number; preparing: boolean },
  voice: OrderVoice,
): string {
  const payLabel =
    order.paymentMethod === "CASH"
      ? order.changeForCents
        ? `dinheiro (troco para ${formatCents(order.changeForCents)})`
        : "dinheiro (sem troco)"
      : "cartão na máquina";
  const status = order.preparing ? `já está ${voice.cooking}` : "foi recebido e vai para a cozinha assim que ela confirmar";
  return `Pedido ${label(order.orderNumber)} confirmado! ✅ Seu pedido ${status} ${voice.at}. Pagamento na ${order.delivery ? "entrega" : "retirada"}: ${payLabel}. Total ${formatCents(order.totalCents)}. Avisaremos quando ${order.delivery ? "sair para entrega" : "estiver pronto para retirada"}!`;
}

export function readyForPickupText(orderNumber: number, voice: OrderVoice): string {
  /* "no X" vira "do X" (marca própria); as demais usam "de X", sem adivinhar o gênero do nome. */
  const of = voice.at.startsWith("no ") ? `do ${voice.storeName}` : `de ${voice.storeName}`;
  const emoji = voice.cooking === "na chapa" ? "🍔" : "✅";
  return `Seu pedido ${label(orderNumber)} está pronto! ${emoji} Pode vir retirar no balcão ${of}.`;
}

export function outForDeliveryText(orderNumber: number): string {
  return `Seu pedido ${label(orderNumber)} saiu para entrega! 🛵 Já já chega aí.`;
}
