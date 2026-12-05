/**
 * Sanitização da resposta da IA (funções puras).
 * A IA NUNCA escreve links: o WhatsApp não renderiza Markdown e ela inventa caminhos inexistentes.
 * Links só saem pelo botão cta_url montado no servidor ou pela mensagem determinística de checkout.
 */

import type { GreetingMode } from "./greeting";

const MARKDOWN_LINK = /\[([^\]]*)\]\(\s*[^)]*\)/g;
const RAW_URL = /(?:https?:\/\/|www\.)[^\s<>()]+/gi;
const HALLUCINATED_APP = /\bapp\.menu-rapido[^\s<>()]*/gi;
const BARE_DOMAIN = /\b(?:[a-z0-9-]+\.)+(?:com|br|app|io|net|org|me|link|dev|xyz)\b(?:\/[^\s<>()]*)?/gi;
const URL_LIKE = /^\s*(?:https?:\/\/|www\.)\S+\s*$|^\s*(?:[a-z0-9-]+\.)+(?:com|br|app|io|net|org|me|link|dev|xyz)\b\S*\s*$/i;

/** Remove a pontuação final que o `\S+` da URL engoliu, devolvendo-a ao texto. */
const keepTrailingPunctuation = (match: string) => match.match(/[.,;!?]+$/)?.[0] ?? "";

function cleanLine(line: string): string {
  const cleaned = line
    .replace(/\(\s*\)|\[\s*\]/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([.,;!?])/g, "$1")
    .trim()
    .replace(/\s*[:\-–—]+$/, "")
    .trim();
  // Sobrou só enfeite (seta, emoji de apontar...)? A linha inteira era o link.
  return /[\p{L}\p{N}]/u.test(cleaned) ? cleaned : "";
}

export function stripUrlsAndMarkdownLinks(text: string): string {
  const lines = text.split("\n").map((line) => {
    const stripped = line
      .replace(MARKDOWN_LINK, (_m, label: string) => (label.trim() && !URL_LIKE.test(label) ? label.trim() : ""))
      .replace(RAW_URL, keepTrailingPunctuation)
      .replace(HALLUCINATED_APP, keepTrailingPunctuation)
      .replace(BARE_DOMAIN, keepTrailingPunctuation);
    return stripped === line ? line : cleanLine(stripped);
  });
  return lines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/* ------------------------------------------------------------------ */
/* Chamada de ferramenta escrita como texto                            */
/* ------------------------------------------------------------------ */

/** Nomes das ferramentas da atendente (o teste confere com as declarações enviadas ao modelo). */
export const TOOL_NAMES = [
  "getDraftCart",
  "sendQuickMenu",
  "escalateToHuman",
  "cancelUnpaidOrder",
  "sendReviewRequest",
  "repeatLastOrder",
  "requestHumanHandoff",
  "updateCart",
  "setDeliveryAndPayment",
] as const;

/** Nada disso existe em uma conversa normal: do primeiro sinal em diante é código. */
const LEAK_START = new RegExp(
  [
    "```",
    String.raw`<\/?\s*(?:function|tool)`,
    String.raw`\{\s*["'](?:name|function|functionCall|tool|tool_name)["']\s*:`,
    String.raw`(?:print\s*\(\s*)?\bdefault_api\b`,
    String.raw`\bmessageText\b`,
    ...TOOL_NAMES.map((name) => String.raw`\b${name}\b`),
  ].join("|"),
  "i",
);
const TOOL_NAME = new RegExp(String.raw`\b(${TOOL_NAMES.join("|")})\b`, "i");

export type LeakedToolCall = {
  /** Texto normal que veio antes do código ("" se a resposta era só o código). */
  before: string;
  /** Ferramenta que a IA tentou chamar, se der para identificar. */
  tool: (typeof TOOL_NAMES)[number] | null;
  /** Argumento messageText recuperado de dentro do código. */
  messageText: string;
};

function readMessageText(code: string): string {
  const start = /\bmessageText\b["']?\s*[:=]\s*/i.exec(code);
  if (!start) return "";
  const rest = code.slice(start.index + start[0].length);
  const quoted = /^(["'])((?:\\.|(?!\1)[^\\])*)(?:\1|$)/.exec(rest);
  const raw = quoted ? quoted[2] : rest.split(/\}|<\/|```/)[0].replace(/[\s)\]>]+$/, "");
  return raw
    .replace(/\\n/g, "\n")
    .replace(/\\(["'\\])/g, "$1")
    .trim();
}

/**
 * Às vezes o modelo ESCREVE a chamada ("<function=sendQuickMenu{messageText:...}>") em vez de executá-la.
 * Devolve o que dá para aproveitar; null quando a resposta é texto normal.
 */
export function findLeakedToolCall(text: string): LeakedToolCall | null {
  const found = LEAK_START.exec(text);
  if (!found) return null;
  const code = text.slice(found.index);
  const name = TOOL_NAME.exec(code)?.[1].toLowerCase();
  const before = text
    .slice(0, found.index)
    .replace(/(?:\bcall\s*:|\bprint\s*\()?[\s[({<*_`]*$/i, "")
    .trim();
  return { before, tool: TOOL_NAMES.find((t) => t.toLowerCase() === name) ?? null, messageText: readMessageText(code) };
}

/** Barreira de saída: código de ferramenta nunca chega ao cliente. */
export function stripLeakedToolCalls(text: string): string {
  return findLeakedToolCall(text)?.before ?? text;
}

/* ------------------------------------------------------------------ */

const TIME_OF_DAY = String.raw`(?:bom dia|boa tarde|boa noite)(?![\p{L}])`;
/** Nome logo após a saudação ("Boa noite, Joao!"): só conta se for seguido de pontuação ou do fim. */
const NAME = String.raw`(?:[,\s]+\p{Lu}[\p{L}'’-]*(?=[!.,…?]|$))?`;
const OPENING = new RegExp(String.raw`^\s*${TIME_OF_DAY}${NAME}[!.,…?\s]*`, "iu");

/**
 * Só em IN_CONVERSATION (pedido já em andamento) e só para "Bom dia/Boa tarde/Boa noite" repetido no
 * começo da resposta. Expressões de continuidade ("Show!", "Fechado!", "Beleza!") ficam intactas.
 * Em FIRST_TODAY e RETURNING_TODAY o texto nunca é alterado. Pode devolver "" se era só a saudação.
 */
export function stripRepeatedGreeting(text: string, mode: GreetingMode): string {
  if (mode !== "IN_CONVERSATION") return text;
  let out = text;
  for (let i = 0; i < 5; i++) {
    const next = out.replace(OPENING, "");
    if (next === out) break;
    out = next;
  }
  out = out.trim();
  return out && out !== text.trim() ? out.charAt(0).toUpperCase() + out.slice(1) : out;
}
