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
  winback: [{ from: "store", text: DEMO_MESSAGES.winback }],
  secondOrder: [{ from: "store", text: DEMO_MESSAGES.secondOrder }],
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

export const DEMO_TICKET = { number: 1047, table: "MESA 04", items: ["1x Smash Duplo", "1x Batata da casa"] };

/** App do entregador: posições no mapa desenhado (100 x 62). */
export const DEMO_COURIER = {
  name: "Carlos",
  store: { x: 13, y: 49 },
  stops: [
    { number: 1051, address: "Av. Central, 845", neighborhood: "Centro", customer: "Marina", charge: "Cobrar R$ 62,00 • Cartão na entrega", x: 74, y: 13 },
    { number: 1048, address: "Rua das Flores, 120", neighborhood: "Jardim das Flores", customer: "Lucas", charge: "Pago online • não cobrar", x: 32, y: 32 },
    { number: 1053, address: "Rua do Bosque, 58", neighborhood: "Vila Nova", customer: "Rafael", charge: "Cobrar R$ 45,90 • Dinheiro", x: 54, y: 44 },
  ],
};

/** Cardápio mostrado na vitrine de amostra. */
export const DEMO_STOREFRONT = {
  categories: ["Lanches", "Combos", "Bebidas"],
  items: [
    { name: DEMO_PRODUCT.name, description: DEMO_PRODUCT.description, priceCents: DEMO_PRODUCT.priceCents },
    { name: "Batata da casa", description: "Porção com molho especial", priceCents: 1890 },
  ],
};

/** Quadro de pedidos de amostra, com os mesmos rótulos do painel. */
export const DEMO_KITCHEN = [
  { column: "Novos", tone: "border-t-sky-500", number: 1048, time: "20:12", minutes: 3, sla: "bg-emerald-600 text-white", type: "Entrega", badge: "bg-violet-500 text-white", customer: "Lucas", address: "Rua das Flores, 120 • Jardim das Flores", items: [{ name: "2x Smash Duplo", addons: "+ 2x Bacon" }], payment: "Cartão na entrega", totalCents: 8780, action: "Aceitar Pedido" },
  { column: "Na Chapa", tone: "border-t-amber-500", number: 1047, time: "19:55", minutes: 20, sla: "bg-amber-400 text-black", type: "Mesa 04", badge: "bg-orange-500 text-white", customer: "Garçom: Ana", address: "", items: [{ name: "1x Smash Duplo", addons: "" }, { name: "1x Batata da casa", addons: "" }], payment: "Conta da mesa", totalCents: 5380, action: "Pronto / Despachar" },
];

/** Nota de compra e estoque de amostra. `baseQty`, `before`, `minimum` e `perSale` na unidade do estoque. */
export const DEMO_STOCK = {
  supplier: "Atacado Modelo",
  date: "04/12",
  product: "Smash Duplo",
  perOrder: 10,
  purchase: [
    { raw: "PAO BRIOCHE 4 PCT", ingredient: "Pão brioche", totalCents: 7960, baseQty: 48, unit: "un", before: 12, minimum: 20, perSale: 1 },
    { raw: "CARNE MOIDA 8KG", ingredient: "Carne moída", totalCents: 27920, baseQty: 8000, unit: "g", before: 1900, minimum: 3000, perSale: 160 },
    { raw: "QJ MUSSARELA 5KG", ingredient: "Queijo mussarela", totalCents: 18950, baseQty: 5000, unit: "g", before: 800, minimum: 1000, perSale: 60 },
  ],
};

export const STOCK_FLOW = {
  badge: "Chega de digitar nota",
  title: "Fotografou a nota, *o estoque se cadastra.* Vendeu, ele baixa sozinho.",
  text: "A compra entra no estoque e no financeiro sem planilha, e cada venda desconta os ingredientes pela receita de cada prato.",
  steps: [
    { title: "Fotografe a nota", text: "A notinha do mercado por foto, ou o arquivo da nota do fornecedor." },
    { title: "Confira e aprove", text: "O sistema lê os itens e sugere o ingrediente. O que ainda não existe é criado ali mesmo." },
    { title: "A venda dá baixa", text: "Cada pedido desconta os ingredientes. Pedido cancelado devolve, e o estoque baixo é avisado." },
  ],
  note: "Demonstração com dados fictícios: toque nos botões. A leitura pode errar, por isso nada entra no estoque sem a sua aprovação. A baixa usa a receita (ficha técnica) que você cadastra para cada produto.",
};
