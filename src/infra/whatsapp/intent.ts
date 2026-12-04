/**
 * Intenções inequívocas, reconhecidas sem IA. Regra PURA. A lista é fechada de propósito: qualquer coisa além dela
 * (dúvida, item citado, frase longa) vai para a atendente.
 */
import { isGreetingOnly, normalizeText } from "./guardrails";
import type { InboundMessage } from "./webhook";

/** Espera para juntar mensagens picotadas em rajada. */
export const DEBOUNCE_MS = 850;

/** Palavras de cortesia que não mudam o pedido ("ta, eu quero o cardápio por favor"). */
const FILLERS = new Set(
  ["oi", "oie", "ola", "opa", "ei", "bom", "boa", "dia", "tarde", "noite", "ta", "entao", "eu", "me", "por", "favor", "pfv", "pf", "ai", "o", "a", "um", "meu", "de", "voces", "vcs", "la", "ok", "blz", "beleza"].map(normalizeText),
);

const MENU_PHRASES = new Set(
  [
    "cardapio", "menu", "cardapio digital", "cardapio rapido", "ver cardapio", "ver menu", "manda cardapio", "manda menu",
    "mandar cardapio", "envia cardapio", "enviar cardapio", "passa cardapio", "quero cardapio", "quero menu", "quero ver cardapio",
    "quero ver menu", "pode mandar cardapio", "manda link", "link cardapio", "link do cardapio", "quero pedir", "quero fazer pedido",
    "fazer pedido", "fazer pedido agora", "gostaria pedir", "gostaria fazer pedido", "queria pedir", "queria fazer pedido",
  ].map(normalizeText),
);

/** "cardapio", "manda o cardápio", "quero pedir", "fazer pedido": pedido direto de abrir o menu. */
export function isDirectMenuIntent(text: string): boolean {
  const tokens = normalizeText(text).split(" ").filter(Boolean);
  if (tokens.length === 0 || tokens.length > 8) return false;
  return MENU_PHRASES.has(tokens.filter((t) => !FILLERS.has(t)).join(" "));
}

const isTyped = (m: InboundMessage) => m.mediaType === "text" || m.mediaType === "interactive";

/** O lote inteiro é só "quero o cardápio" (com ou sem cumprimento junto). */
export function isDirectMenuBatch(messages: InboundMessage[]): boolean {
  if (messages.length === 0 || !messages.every(isTyped)) return false;
  const texts = messages.map((m) => m.content);
  return texts.some(isDirectMenuIntent) && texts.every((t) => isDirectMenuIntent(t) || isGreetingOnly(t));
}

/** Quanto esperar antes de responder: nada quando a última mensagem já está completa (pergunta, pedido direto ou toque em botão). */
export function debounceFor(last: InboundMessage): number {
  if (last.mediaType === "interactive") return 0;
  if (last.mediaType === "text" && (/\?\s*$/.test(last.content) || isDirectMenuIntent(last.content))) return 0;
  return DEBOUNCE_MS;
}
