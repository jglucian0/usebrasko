/**
 * Botão do Cardápio Rápido: textos fixos usados sem IA (pedido direto de cardápio), marcas do que já foi enviado e o
 * atalho "repetir pedido". Funções puras; o agent.ts cuida do envio.
 */

import { NEUTRAL_BRAND, welcomeBackLine, welcomeLine, type BotBrand } from "@/core/store/bot-brand";

import type { GreetingMode } from "./greeting";
import { capitalize, normalizeText } from "./guardrails";
import { PASSPORT_BOT } from "@/core/themes/passport-travel/identity";

export const REPEAT_BUTTON_TITLE = "Repetir pedido";

/** Corpo reserva do botão do Cardápio Rápido (quando o texto da IA não pode sair). */
export const MENU_BUTTON_BODY = "Aqui está o nosso cardápio digital 👇\nÉ rapidinho: escolhe, finaliza e pronto!";

/** Todos os corpos de botão do cardápio que o bot já envia (para saber se o link foi mandado há pouco). */
export const MENU_BUTTON_BODIES: readonly string[] = [
  MENU_BUTTON_BODY,
  PASSPORT_BOT.startMenuBody,
  "Escolha seu pedido pelo cardápio 👇",
];

/** Marcas que ficam só no histórico: dizem que o botão saiu junto daquela mensagem. Nunca vão para o cliente. */
export const MENU_SENT_MARKER = "[botão do cardápio enviado]";
export const REVIEW_SENT_MARKER = "[botão de avaliação enviado]";

export function stripSentMarkers(text: string): string {
  return text.split(MENU_SENT_MARKER).join("").split(REVIEW_SENT_MARKER).join("").trim();
}

/** Esta mensagem do histórico levou o botão do cardápio? (as antigas são reconhecidas pelo corpo fixo) */
export function isMenuMessage(content: string): boolean {
  return content.includes(MENU_SENT_MARKER) || MENU_BUTTON_BODIES.some((b) => content.includes(b));
}

/** O link do Cardápio Rápido vale 30 min: dentro desta janela o bot lembra do link em vez de reenviar o botão. */
export const MENU_BUTTON_FRESH_MS = 20 * 60 * 1000;

/** Lembretes (texto, sem botão) quando o cliente insiste em pedir pelo chat e o link já foi enviado. */
export const MENU_REMINDER_REPLIES: readonly string[] = [
  "Por aqui não consigo anotar pedidos 😃 Você faz o pedido pelo link do cardápio que já te enviei: é só escolher os itens, adicionar à sacola e finalizar por lá.",
  "O pedido é feito pelo cardápio digital que mandei acima. É só escolher os itens, adicionar à sacola e finalizar por lá 😃",
  "Pra eu conseguir enviar o pedido pra cozinha, ele precisa ser feito pelo link do cardápio que enviei. Escolhe os itens, coloca na sacola e finaliza por lá!",
  "Aqui no chat eu não anoto pedido, mas é rapidinho: abre o link do cardápio que te mandei, monta a sacola e finaliza. Qualquer dúvida é só falar 😊",
];

/**
 * Quantos lembretes o bot dá antes de chamar uma atendente. Com 1: o cliente pede pelo chat, recebe o lembrete do link;
 * se INSISTIR de novo (2ª tentativa), o bot para por 30 min e avisa que uma atendente vai ajudar.
 */
export const MENU_REMINDERS_BEFORE_HANDOFF = 1;

/** Aviso ao cliente quando o bot passa o atendimento para uma pessoa por causa da insistência em pedir pelo chat. */
export const INSIST_HANDOFF_REPLY = "Entendi! Vou chamar uma atendente para te ajudar com o pedido por aqui. Já já ela fala com você 😊";

/**
 * A resposta aponta para o botão ("é só tocar aqui embaixo 👇"): sem ele junto, o cliente fica sem ter onde tocar.
 * Pergunta ("quer que eu te mande o cardápio?") é oferta: espera o cliente responder.
 */
export function replyPointsToMenu(reply: string): boolean {
  if (/\?[\s\p{Extended_Pictographic}️]*$/u.test(reply)) return false;
  return /👇|\b(no|pelo|neste|nesse) link\b|aqui embaixo|bot[aã]o abaixo/i.test(reply);
}

/** Resposta só em texto que aponta para o botão: ele vai junto, na MESMA mensagem. Nunca com loja fechada, pedido em andamento ou botão recém-enviado. */
export function shouldAttachMenu(input: { reply: string; storeOpen: boolean; hasActiveOrder: boolean; menuSentRecently: boolean }): boolean {
  if (!input.storeOpen || input.hasActiveOrder || input.menuSentRecently) return false;
  return replyPointsToMenu(input.reply);
}

/** Escolhe um lembrete que não tenha saído nas últimas mensagens do bot. */
export function pickMenuReminder(sentRecently: string[]): string {
  const fresh = MENU_REMINDER_REPLIES.filter((r) => !sentRecently.includes(r));
  const pool = fresh.length > 0 ? fresh : MENU_REMINDER_REPLIES;
  return pool[Math.floor(Math.random() * pool.length)];
}

/** Frases do botão quando o cliente pede o cardápio direto (sem IA). A primeira que ainda não saiu no atendimento. */
export const DIRECT_MENU_LINES: readonly string[] = [
  "É só tocar no botão aqui embaixo: abre com fotos e preços, você escolhe e já cai direto na nossa cozinha 👇",
  "Tá na mão! No botão abaixo você vê tudo com foto e preço, monta o pedido e finaliza 👇",
  "Claro! Abre pelo botão aqui embaixo, escolhe com calma e finaliza por lá 👇",
];

export type DirectMenuInput = {
  greeting: string;
  mode: GreetingMode;
  /** Primeiro nome de quem já é cliente. */
  firstName?: string | null;
  brand?: BotBrand;
  attendant?: string;
  /** Mensagens que a atendente já mandou neste atendimento (para não repetir a frase). */
  sent?: string[];
};

/** Corpo da ÚNICA mensagem (com o botão) para quem pediu o cardápio. */
export function buildDirectMenuReply({ greeting, mode, firstName, brand = NEUTRAL_BRAND, attendant = "Malu", sent = [] }: DirectMenuInput): string {
  const line = DIRECT_MENU_LINES.find((l) => !sent.some((s) => s.includes(l))) ?? DIRECT_MENU_LINES[sent.length % DIRECT_MENU_LINES.length];
  if (mode !== "FIRST_TODAY") return line;
  const hello = firstName ? welcomeBackLine(brand, true, firstName, greeting) : `${capitalize(greeting)}! ${welcomeLine(brand, attendant)}`;
  return `${hello}\n${line}`;
}

/** Clique no atalho antigo (a Meta devolve o título do botão como texto). */
export function isRepeatRequest(texts: string[]): boolean {
  return texts.length === 1 && normalizeText(texts[0]) === normalizeText(REPEAT_BUTTON_TITLE);
}
