/**
 * Loja modelo do site institucional (/loja-modelo): cardápio fictício e carrinho. Nada é enviado nem gravado.
 * Regra pura; valores em centavos.
 */
import { offlineOrderPlacedText } from "@/core/whatsapp/order-messages";

export type DemoItem = { id: string; category: string; name: string; description: string; priceCents: number };

export const DEMO_MENU: readonly DemoItem[] = [
  { id: "smash", category: "Lanches", name: "Smash Duplo Artesanal", description: "Dois discos, cheddar, picles e molho da casa", priceCents: 3490 },
  { id: "salada", category: "Lanches", name: "X-Salada da Casa", description: "Burger, queijo, alface, tomate e maionese verde", priceCents: 2890 },
  { id: "bacon", category: "Lanches", name: "X-Bacon Crocante", description: "Burger, queijo, bacon e cebola caramelizada", priceCents: 3290 },
  { id: "batata", category: "Acompanhamentos", name: "Batata da Casa", description: "Porção individual com páprica", priceCents: 1590 },
  { id: "refri", category: "Bebidas", name: "Refrigerante Lata", description: "350 ml, gelado", priceCents: 700 },
];

export const DEMO_DELIVERY_FEE_CENTS = 800;
const MAX_QUANTITY = 20;

export type DemoCart = Readonly<Record<string, number>>;

export type DemoCheckout = { delivery: boolean; payment: "CARD_ON_DELIVERY" | "CASH" };

/** Soma `delta` à quantidade do item; item desconhecido não entra e zero sai do carrinho. */
export function changeQuantity(cart: DemoCart, id: string, delta: number): DemoCart {
  if (!DEMO_MENU.some((item) => item.id === id)) return cart;
  const next = Math.min(MAX_QUANTITY, Math.max(0, (cart[id] ?? 0) + delta));
  const rest = Object.fromEntries(Object.entries(cart).filter(([key]) => key !== id));
  return next ? { ...rest, [id]: next } : rest;
}

export function cartSummary(cart: DemoCart, delivery: boolean) {
  const lines = DEMO_MENU.filter((item) => cart[item.id]).map((item) => ({ item, quantity: cart[item.id], totalCents: item.priceCents * cart[item.id] }));
  const itemsCents = lines.reduce((sum, line) => sum + line.totalCents, 0);
  const feeCents = delivery && itemsCents > 0 ? DEMO_DELIVERY_FEE_CENTS : 0;
  return { lines, count: lines.reduce((sum, line) => sum + line.quantity, 0), itemsCents, feeCents, totalCents: itemsCents + feeCents };
}

/** A confirmação que o cliente receberia no WhatsApp: o mesmo texto que o sistema envia. */
export function demoConfirmation(cart: DemoCart, checkout: DemoCheckout): string {
  return offlineOrderPlacedText(
    { orderNumber: 1048, delivery: checkout.delivery, paymentMethod: checkout.payment, changeForCents: null, totalCents: cartSummary(cart, checkout.delivery).totalCents, preparing: true },
    { cooking: "na chapa", at: "na Sua Loja", of: "da Sua Loja" },
  );
}
