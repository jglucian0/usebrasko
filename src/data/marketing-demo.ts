/**
 * Dados FICTÍCIOS das telas do site institucional. As mensagens da Malu saem dos MESMOS modelos e textos que o sistema
 * envia (`core/whatsapp/templates.ts`, avisos de pedido, nota); a resposta ao pedido de cardápio é a própria função do bot.
 */
import { buildBotBrand } from "@/core/store/bot-brand";
import { DEFAULT_CART_TEXT, DEFAULT_RATING_TEXT } from "@/core/store/bot-messages";
import { ratingThanksText } from "@/core/store/ratings";
import { storePhrases } from "@/core/store/store-article";
import { offlineOrderPlacedText, outForDeliveryText } from "@/core/whatsapp/order-messages";
import { renderTemplateExample, templateSpec } from "@/core/whatsapp/templates";
import { buildDirectMenuReply } from "@/infra/whatsapp/start-flow";

export const DEMO_STORE_URL = "sualoja.usebrasko.com.br";
export const DEMO_ATTENDANT = "Malu";

/** Ilustração da Malu (fundo transparente) e o recorte do rosto para os avatares. */
export const MALU_IMAGE = { src: "/brasko/malu.webp", width: 800, height: 1374, alt: "Malu, a atendente virtual da Brasko" };
export const MALU_FACE = "/brasko/malu-rosto.webp";

const customer = "Lucas";
const store = storePhrases("Sua Loja");
const named = (text: string) => text.replace("{nome}", customer);
const offer = { nome: customer, loja: store.of, lanche: "Smash Duplo", desconto: "10%", validade: "sexta, 11/12" };

export const DEMO_MESSAGES = {
  secondOrder: renderTemplateExample(templateSpec("SECOND_ORDER"), { ...offer, atendente: DEMO_ATTENDANT }),
  winback: renderTemplateExample(templateSpec("WINBACK"), offer),
  expiring: renderTemplateExample(templateSpec("MILES_EXPIRY"), { nome: customer, loja: store.of, saldo: "850 pontos", data: "20/12" }),
  /* Dentro das 24 h o lembrete vai como texto, com o botão do carrinho salvo. */
  cart: named(DEFAULT_CART_TEXT),
  cartButton: templateSpec("CART").button!.text,
  hello: "Oi, manda o cardápio",
  menuBody: buildDirectMenuReply({
    greeting: "Boa noite",
    mode: "FIRST_TODAY",
    brand: buildBotBrand({ name: "Sua Loja", flagship: false, niche: "HAMBURGUERIA" }),
    attendant: DEMO_ATTENDANT,
  }),
  menuButton: "Cardápio Rápido",
  audio: "🎤 Áudio (0:07): “até que horas vocês entregam?”",
  hoursAnswer: "Hoje vamos até as 23h. Posso ajudar em mais alguma coisa?",
  accepted: offlineOrderPlacedText(
    { orderNumber: 1048, delivery: true, paymentMethod: "CARD_ON_DELIVERY", changeForCents: null, totalCents: 8780, preparing: true },
    { cooking: "na chapa", ...store },
  ),
  outForDelivery: outForDeliveryText(1048),
  rating: named(DEFAULT_RATING_TEXT),
  ratingGoodReply: ratingThanksText("GOOGLE", customer),
  ratingGoodButton: "Avaliar no Google",
  ratingBadReply: ratingThanksText("SORRY", customer),
};

/** `notice` é a legenda no meio da conversa (o que acontece no painel), não uma mensagem enviada. */
export type DemoMessage = { from: "store" | "customer" | "notice"; text: string; button?: string };

export const DEMO_CONVERSATIONS = {
  welcome: [
    { from: "customer", text: DEMO_MESSAGES.hello },
    { from: "store", text: DEMO_MESSAGES.menuBody, button: DEMO_MESSAGES.menuButton },
    { from: "customer", text: DEMO_MESSAGES.audio },
    { from: "store", text: DEMO_MESSAGES.hoursAnswer },
  ],
  cart: [{ from: "store", text: DEMO_MESSAGES.cart, button: DEMO_MESSAGES.cartButton }],
  winback: [
    { from: "store", text: DEMO_MESSAGES.secondOrder },
    { from: "store", text: DEMO_MESSAGES.winback },
  ],
  expiring: [{ from: "store", text: DEMO_MESSAGES.expiring }],
  rating: [
    { from: "store", text: DEMO_MESSAGES.rating },
    { from: "customer", text: "2" },
    { from: "store", text: DEMO_MESSAGES.ratingBadReply },
    { from: "notice", text: "No painel: conversa sinalizada para a equipe assumir" },
    { from: "notice", text: "Outro cliente, nota alta" },
    { from: "customer", text: "5" },
    { from: "store", text: DEMO_MESSAGES.ratingGoodReply, button: DEMO_MESSAGES.ratingGoodButton },
  ],
  tracking: [
    { from: "store", text: DEMO_MESSAGES.accepted },
    { from: "store", text: DEMO_MESSAGES.outForDelivery },
    { from: "store", text: DEMO_MESSAGES.rating },
  ],
} satisfies Record<string, DemoMessage[]>;

export type ConversationId = keyof typeof DEMO_CONVERSATIONS;

export const DEMO_PRODUCT = { name: "Smash Duplo Artesanal", description: "Dois discos, cheddar, picles e molho da casa", priceCents: 3490, cashbackCents: 350 };

export const DEMO_LOYALTY = { balance: 850, unit: "pontos", discountCents: 850, perReal: 1 };

/** Mesmas colunas da tabela "Origem das vendas" do painel. */
export const DEMO_SOURCES = [
  { source: "direto", orders: 214, revenueCents: 1_182_000 },
  { source: "instagram", orders: 131, revenueCents: 764_500 },
  { source: "whatsapp", orders: 96, revenueCents: 531_200 },
];

export const DEMO_DRE = [
  { label: "Receita bruta", cents: 4_820_000 },
  { label: "Descontos e estornos", cents: -214_000 },
  { label: "CMV", cents: -1_398_000 },
  { label: "Taxas e comissões", cents: -131_000 },
  { label: "Despesas fixas", cents: -1_870_000 },
];

export const DEMO_TICKET = { number: 1048, table: "MESA 04", items: ["2x Smash Duplo", "  + bacon", "1x Batata da casa"] };

export const DEMO_STOPS = [
  { number: 1048, address: "Rua das Flores, 120", charge: "Pago online" },
  { number: 1051, address: "Av. Central, 845", charge: "Cobrar R$ 62,00" },
];
