/**
 * Simulação da conversa de UMA loja no WhatsApp, sem Meta, sem token válido e sem gravar nada. Regra PURA: monta tudo
 * com as MESMAS funções do envio real (roteiro de início, personalidade, avisos de pedido e formato da API).
 */
import { calculateCart } from "@/core/cart/calculate-cart";
import type { DeliveryArea } from "@/core/delivery/area";
import { fallbackZoneFor, withQuotedFee } from "@/core/delivery/quote";
import { getProductDisplayPrice } from "@/core/menu/pricing";
import type { CatalogCategory, CatalogProduct } from "@/core/schemas/product";
import type { BotBrand } from "@/core/store/bot-brand";
import { applyEmojiPolicy, type EmojiLevel } from "@/core/store/bot-persona";
import { storePhrases } from "@/core/store/store-article";
import { offlineOrderPlacedText, outForDeliveryText, paymentConfirmedText, readyForPickupText, type OrderVoice } from "@/core/whatsapp/order-messages";
import { buttonsPayload, ctaPayload, textPayload } from "@/core/whatsapp/payloads";
import { formatCents } from "@/lib/utils";

import { buildStartFlow, repeatButtonBody, REPEAT_BUTTON_ID, REPEAT_BUTTON_TITLE } from "./start-flow";

/** Telefone fictício dos payloads e marca no lugar do token (um token real permitiria pedir de verdade). */
export const SIMULATED_PHONE = "5500900000000";
export const SIMULATED_TOKEN = "SIMULACAO";

export type SimulationInput = {
  store: {
    name: string;
    /** "Como citar a loja" escrito pelo dono. */
    storePhrase?: string | null;
    /** Endereço público dos links (sem barra final). */
    baseUrl: string;
    publicPhone: string | null;
    /** Nulo quando a loja não atende em endereço físico. */
    address: string | null;
    pickup: boolean;
    statusText: string;
    hoursLines: string[];
  };
  brand: BotBrand;
  attendant: string;
  emojis: EmojiLevel;
  greeting: string;
  categories: CatalogCategory[];
  area: DeliveryArea;
  estimatedMinutes: number;
};

export type SimulatedMessage = {
  from: "customer" | "store";
  title?: string;
  body: string;
  button?: { label: string; url?: string };
  /** Exatamente o que iria para a Cloud API (só nas mensagens da loja). */
  payload?: unknown;
};

export type SimulatedMenu = { name: string; products: { name: string; price: string; addons: string[] }[] }[];

export type Simulation = {
  newCustomer: SimulatedMessage[];
  returningCustomer: SimulatedMessage[];
  menu: SimulatedMenu;
  order: { lines: string[]; deliveryType: "DELIVERY" | "PICKUP"; subtotal: string; fee: string; total: string; totalCents: number } | null;
  afterOrder: SimulatedMessage[];
  /** O que falta no cadastro para a conversa ficar completa. */
  warnings: string[];
};

function menuView(categories: CatalogCategory[]): SimulatedMenu {
  return categories
    .map((c) => ({
      name: c.name,
      products: c.products
        .filter((p) => p.isAvailable)
        .map((p) => {
          const price = getProductDisplayPrice(p);
          return { name: p.name, price: `${price.from ? "a partir de " : ""}${formatCents(price.cents)}`, addons: p.addonGroups.map((g) => g.name) };
        }),
    }))
    .filter((c) => c.products.length > 0);
}

/** Os adicionais mínimos obrigatórios de um produto (os primeiros de cada grupo). */
function requiredAddons(product: CatalogProduct) {
  return product.addonGroups.flatMap((g) => g.addons.slice(0, g.minSelections).map((a) => ({ addonId: a.id, quantity: 1 })));
}

function sampleOrder(input: SimulationInput, products: CatalogProduct[]): Simulation["order"] {
  if (products.length === 0) return null;
  const deliveryType = input.area.tiers.length > 0 || !input.store.pickup ? "DELIVERY" : "PICKUP";
  const baseZone = fallbackZoneFor({ ...input.area, zoneTable: false }, input.area.cityName, input.estimatedMinutes);
  const zone = deliveryType === "DELIVERY" && baseZone ? withQuotedFee(baseZone, input.area.tiers[0]?.feeCents ?? 0) : null;
  for (const picked of [products.slice(0, 2), products.slice(0, 1)]) {
    const calc = calculateCart({
      items: picked.map((p) => ({ productId: p.id, quantity: 1, addons: requiredAddons(p) })),
      catalog: products,
      deliveryType,
      deliveryZone: zone,
      minOrderCents: 0,
    });
    if (!calc.ok) continue;
    return {
      lines: calc.lines.map((l) => `${l.quantity}x ${l.productName}${l.addons.length ? ` (+ ${l.addons.map((a) => a.name).join(", ")})` : ""} — ${formatCents(l.totalItemCents)}`),
      deliveryType,
      subtotal: formatCents(calc.subtotalCents),
      fee: formatCents(calc.totalCents - calc.subtotalCents),
      total: formatCents(calc.totalCents),
      totalCents: calc.totalCents,
    };
  }
  return null;
}

export function buildSimulation(input: SimulationInput): Simulation {
  const { store, brand, attendant, emojis, greeting } = input;
  const menuUrl = `${store.baseUrl}/cardapio-rapido?token=${SIMULATED_TOKEN}`;
  const emoji = (text: string) => applyEmojiPolicy(text, emojis, false);
  const say = (text: string, title?: string): SimulatedMessage => {
    const body = emoji(text);
    return { from: "store", body, title, payload: textPayload(SIMULATED_PHONE, body) };
  };
  const menuButton = (text: string): SimulatedMessage => {
    const body = emoji(text);
    return { from: "store", body, button: { label: "Cardápio Rápido", url: menuUrl }, payload: ctaPayload(SIMULATED_PHONE, body, "Cardápio Rápido", menuUrl) };
  };

  const available = input.categories.flatMap((c) => c.products).filter((p) => p.isAvailable && p.priceCents > 0);
  const fresh = buildStartFlow(greeting, "FIRST_TODAY", { isRegistered: false }, brand, attendant);
  const known = buildStartFlow(greeting, "FIRST_TODAY", { isRegistered: true, firstName: "Ana", lastOrderSummary: available[0] ? `1x ${available[0].name}` : null }, brand, attendant);

  const returning: SimulatedMessage[] = [{ from: "customer", body: "Oi" }, ...known.preface.map((t) => say(t)), menuButton(known.ctaBody)];
  if (known.repeatSummary) {
    const body = emoji(repeatButtonBody(known.repeatSummary));
    returning.push({ from: "store", body, button: { label: REPEAT_BUTTON_TITLE }, payload: buttonsPayload(SIMULATED_PHONE, body, [{ id: REPEAT_BUTTON_ID, title: REPEAT_BUTTON_TITLE }]) });
  }

  const order = sampleOrder(input, available);
  const voice: OrderVoice = { cooking: brand.cooking, ...storePhrases(store.name, store.storePhrase || (brand.flagship ? brand.of : null)) };
  const number = 1234;
  const delivery = order?.deliveryType === "DELIVERY";
  const afterOrder: SimulatedMessage[] = order
    ? [
        say(paymentConfirmedText({ orderNumber: number, delivery }, voice), "Pagamento online aprovado"),
        say(offlineOrderPlacedText({ orderNumber: number, delivery, paymentMethod: "CARD_ON_DELIVERY", changeForCents: null, totalCents: order.totalCents, preparing: true }, voice), "Pagamento na entrega ou retirada"),
        ...(delivery ? [say(outForDeliveryText(number), "Saiu para entrega")] : []),
        ...(store.pickup ? [say(readyForPickupText(number, voice), "Pronto para retirada")] : []),
      ]
    : [];

  const warnings = [
    available.length > 0 ? "" : "Nenhum produto disponível no cardápio.",
    store.publicPhone ? "" : "Sem WhatsApp/telefone público em Configurações → Loja.",
    input.area.origin ? "" : "Sem ponto da loja no mapa (Áreas e Frete): a entrega não é calculada.",
    input.area.tiers.length > 0 ? "" : "Sem faixas de frete cadastradas.",
    store.pickup && !store.address ? "Retirada ligada, mas sem endereço cadastrado." : "",
  ].filter(Boolean);

  return {
    newCustomer: [{ from: "customer", body: "Oi" }, ...fresh.preface.map((t) => say(t)), menuButton(fresh.ctaBody)],
    returningCustomer: returning,
    menu: menuView(input.categories),
    order,
    afterOrder,
    warnings,
  };
}
