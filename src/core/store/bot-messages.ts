import { z } from "zod";
import { agreeStoreVariable } from "./store-article";

/**
 * Mensagens automáticas do bot de WhatsApp configuráveis no painel (Configurações).
 * Textos vazios usam as mensagens padrão da casa. Atrasos em minutos.
 *
 * Variáveis aceitas nos textos: {nome} (primeiro nome do cliente), {atendente} (nome da atendente, ex.: "Malu"),
 * {loja} (nome da loja) e {abertura} (próxima abertura, só no aviso de loja fechada).
 */
export type BotMessages = {
  /** Nome da atendente: assina as mensagens ({atendente}) e é como a IA se apresenta. */
  attendantName: string;
  /**
   * Como a loja é citada nos modelos de WhatsApp, COM o "do/da/de": "do Passaporte Burguer", "da Padaria Sol".
   * Vazio = "de {nome da loja}" (a Passaporte, de marca própria, usa "do Passaporte Burguer").
   */
  storePhrase: string;
  /** Avisa "estamos fechados" quando o cliente chama com a loja fechada. */
  closedEnabled: boolean;
  closedText: string;
  /** Avisa que a loja abriu a quem chamou enquanto estava fechada. */
  reopenEnabled: boolean;
  reopenText: string;
  /** Espera (min) depois da abertura antes de enviar; sorteada entre o mínimo e o máximo. */
  reopenDelayMinMin: number;
  reopenDelayMaxMin: number;
  /** Convite para quem puxou conversa com a loja aberta e não pediu. */
  abandonedEnabled: boolean;
  abandonedText: string;
  abandonedDelayMinMin: number;
  abandonedDelayMaxMin: number;
  /** Carrinho abandonado: o cliente chegou ao checkout, não pediu e recebe um lembrete. */
  cartEnabled: boolean;
  cartText: string;
  /** Espera (min) depois de abrir o checkout antes de lembrar: sorteada entre o mínimo e o máximo. */
  cartDelayMin: number;
  cartDelayMaxMin: number;
  /** Desconto (%) do cupom pessoal enviado junto; 0 = lembrete sem cupom. */
  cartCouponPercent: number;
  cartCouponValidHours: number;
  /** Avaliação pós-entrega: pede a nota (1 a 5) depois que o pedido é entregue. */
  ratingEnabled: boolean;
  ratingText: string;
  /** Espera (min) depois da entrega antes de pedir a nota. */
  ratingDelayMin: number;
  /** A partir desta nota (1–5) o cliente é convidado a avaliar também no Google. */
  ratingGoogleMin: number;
};

export const DEFAULT_ATTENDANT_NAME = "Malu";
/** Quando o nome da loja não está disponível, {loja} vira este texto neutro. */
export const DEFAULT_STORE_LABEL = "nossa loja";

export const DEFAULT_BOT_MESSAGES: BotMessages = {
  attendantName: DEFAULT_ATTENDANT_NAME,
  storePhrase: "",
  closedEnabled: true,
  closedText: "",
  reopenEnabled: true,
  reopenText: "",
  reopenDelayMinMin: 5,
  reopenDelayMaxMin: 20,
  abandonedEnabled: true,
  abandonedText: "",
  abandonedDelayMinMin: 40,
  abandonedDelayMaxMin: 60,
  cartEnabled: true,
  cartText: "",
  cartDelayMin: 10,
  cartDelayMaxMin: 15,
  cartCouponPercent: 0,
  cartCouponValidHours: 24,
  ratingEnabled: true,
  ratingText: "",
  ratingDelayMin: 40,
  ratingGoogleMin: 4,
};

/** Texto padrão do aviso de loja fechada (usado como exemplo no painel). */
export const DEFAULT_CLOSED_TEXT = "Oi! No momento estamos fechados 😴 {abertura} Assim que abrirmos, te chamo por aqui!";
export const DEFAULT_REOPEN_TEXT = "Oi {nome}! Já abrimos aqui na {loja} 🔥 A chapa já está quente. Bora escolher o lanche de hoje?";

/** Lembrete de carrinho abandonado: sem cupom / com cupom (usado quando o desconto está ligado e o texto está em branco). */
export const DEFAULT_CART_TEXT = "Oi {nome}! Seu pedido ficou esperando por aqui 🍔 Quer finalizar? É só tocar no botão abaixo.";
export const DEFAULT_CART_COUPON_TEXT =
  "Oi {nome}! Seu pedido ficou esperando por aqui 🍔 Separei o cupom {cupom} com {desconto} de desconto pra você finalizar. É só tocar no botão abaixo.";

/** Pedido de nota pós-entrega (o aviso do que a nota significa vem na lista de opções). */
export const DEFAULT_RATING_TEXT = "Oi {nome}! Seu pedido chegou direitinho? Conta pra gente: que nota você dá de 1 a 5? 🍔";

const text = z.string().trim().max(600);
const minutes = (max: number) => z.number().int().min(0).max(max);

export const botMessagesSchema = z
  .object({
    /** Vazio volta para o nome padrão (a atendente nunca fica sem nome). */
    attendantName: z
      .string()
      .trim()
      .max(30)
      .transform((v) => v.replace(/\s+/g, " ") || DEFAULT_ATTENDANT_NAME),
    storePhrase: z
      .string()
      .trim()
      .max(60)
      .transform((v) => v.replace(/\s+/g, " ")),
    closedEnabled: z.boolean(),
    closedText: text,
    reopenEnabled: z.boolean(),
    reopenText: text,
    reopenDelayMinMin: minutes(240),
    reopenDelayMaxMin: minutes(240),
    abandonedEnabled: z.boolean(),
    abandonedText: text,
    abandonedDelayMinMin: minutes(240),
    abandonedDelayMaxMin: minutes(240),
    cartEnabled: z.boolean(),
    cartText: text,
    cartDelayMin: minutes(240),
    cartDelayMaxMin: minutes(240),
    cartCouponPercent: z.number().int().min(0).max(50),
    cartCouponValidHours: z.number().int().min(1).max(168),
    ratingEnabled: z.boolean(),
    ratingText: text,
    ratingDelayMin: minutes(240),
    ratingGoogleMin: z.number().int().min(1).max(5),
  })
  .refine((v) => v.reopenDelayMinMin <= v.reopenDelayMaxMin, {
    message: "No aviso de abertura, o tempo mínimo não pode ser maior que o máximo.",
    path: ["reopenDelayMaxMin"],
  })
  .refine((v) => v.cartDelayMin <= v.cartDelayMaxMin, {
    message: "No carrinho, o tempo mínimo não pode ser maior que o máximo.",
    path: ["cartDelayMaxMin"],
  })
  .refine((v) => v.abandonedDelayMinMin <= v.abandonedDelayMaxMin, {
    message: "No convite, o tempo mínimo não pode ser maior que o máximo.",
    path: ["abandonedDelayMaxMin"],
  });

/** Completa o que veio do banco (nulo/parcial/inválido) com os padrões. */
export function resolveBotMessages(raw: unknown): BotMessages {
  const merged = { ...DEFAULT_BOT_MESSAGES, ...(raw && typeof raw === "object" ? (raw as object) : {}) };
  /* Configuração antiga (só o mínimo do carrinho): o máximo nunca fica abaixo dele, senão tudo voltaria ao padrão. */
  if (!raw || typeof raw !== "object" || (raw as { cartDelayMaxMin?: unknown }).cartDelayMaxMin === undefined) {
    merged.cartDelayMaxMin = Math.max(merged.cartDelayMin, DEFAULT_BOT_MESSAGES.cartDelayMaxMin);
  }
  const parsed = botMessagesSchema.safeParse(merged);
  return parsed.success ? parsed.data : { ...DEFAULT_BOT_MESSAGES };
}

/** Sorteia o atraso (ms) entre o mínimo e o máximo configurados, em minutos. */
export function randomDelayMs(minMin: number, maxMin: number, random: () => number = Math.random): number {
  const lo = Math.min(minMin, maxMin);
  const hi = Math.max(minMin, maxMin);
  return Math.round((lo + random() * (hi - lo)) * 60_000);
}

/** Troca {nome}, {atendente}, {abertura}… (a preposição antes de {loja} concorda com o nome); sem nome some junto com o espaço antes dele ("Oi {nome}!" -> "Oi!"). */
export function renderBotText(
  template: string,
  vars: { nome?: string | null; atendente?: string | null; loja?: string | null; abertura?: string | null; cupom?: string | null; desconto?: string | null },
): string {
  return agreeStoreVariable(template, vars.loja)
    .replace(/\{atendente\}/gi, vars.atendente?.trim() || DEFAULT_ATTENDANT_NAME)
    .replace(/\{loja\}/gi, vars.loja?.trim() || DEFAULT_STORE_LABEL)
    .replace(/\s*\{nome\}/gi, vars.nome ? ` ${vars.nome}` : "")
    .replace(/\{abertura\}/gi, vars.abertura ?? "")
    .replace(/\{cupom\}/gi, vars.cupom ?? "")
    .replace(/\{desconto\}/gi, vars.desconto ?? "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ +([!?.,])/g, "$1")
    .trim();
}

/** Valores de exemplo usados na prévia das mensagens (nada disso é enviado a clientes). */
export const PREVIEW_SAMPLE_VARS = {
  loja: "Sua Loja",
  nome: "Maria",
  abertura: "Por enquanto abrimos hoje às 18h.",
  cupom: "VOLTA10",
  desconto: "10%",
} as const;

/** Prévia de uma mensagem do bot: texto em branco usa o padrão da casa; variáveis viram valores de exemplo. */
export function previewBotText(template: string, fallback: string, attendantName: string, storeName?: string | null): string {
  return renderBotText(template.trim() || fallback, { ...PREVIEW_SAMPLE_VARS, ...(storeName?.trim() ? { loja: storeName.trim() } : {}), atendente: attendantName });
}
