import { z } from "zod";

/**
 * Mensagens automáticas do bot de WhatsApp configuráveis no painel (Configurações).
 * Textos vazios usam as mensagens padrão da casa. Atrasos em minutos.
 *
 * Variáveis aceitas nos textos: {nome} (primeiro nome do cliente) e {abertura} (próxima abertura, só no aviso de loja fechada).
 */
export type BotMessages = {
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
};

export const DEFAULT_BOT_MESSAGES: BotMessages = {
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
};

/** Texto padrão do aviso de loja fechada (usado como exemplo no painel). */
export const DEFAULT_CLOSED_TEXT = "Oi! No momento estamos fechados 😴 {abertura} Assim que abrirmos, te chamo por aqui!";
export const DEFAULT_REOPEN_TEXT = "Oi {nome}! Já abrimos aqui no Passaporte Burguer 🍔 A chapa já está quente. Bora escolher o lanche de hoje?";

const text = z.string().trim().max(600);
const minutes = (max: number) => z.number().int().min(0).max(max);

export const botMessagesSchema = z
  .object({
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
  })
  .refine((v) => v.reopenDelayMinMin <= v.reopenDelayMaxMin, {
    message: "No aviso de abertura, o tempo mínimo não pode ser maior que o máximo.",
    path: ["reopenDelayMaxMin"],
  })
  .refine((v) => v.abandonedDelayMinMin <= v.abandonedDelayMaxMin, {
    message: "No convite, o tempo mínimo não pode ser maior que o máximo.",
    path: ["abandonedDelayMaxMin"],
  });

/** Completa o que veio do banco (nulo/parcial/inválido) com os padrões. */
export function resolveBotMessages(raw: unknown): BotMessages {
  const merged = { ...DEFAULT_BOT_MESSAGES, ...(raw && typeof raw === "object" ? (raw as object) : {}) };
  const parsed = botMessagesSchema.safeParse(merged);
  return parsed.success ? parsed.data : { ...DEFAULT_BOT_MESSAGES };
}

/** Sorteia o atraso (ms) entre o mínimo e o máximo configurados, em minutos. */
export function randomDelayMs(minMin: number, maxMin: number, random: () => number = Math.random): number {
  const lo = Math.min(minMin, maxMin);
  const hi = Math.max(minMin, maxMin);
  return Math.round((lo + random() * (hi - lo)) * 60_000);
}

/** Troca {nome} e {abertura}; sem nome some junto com o espaço antes dele ("Oi {nome}!" -> "Oi!"). */
export function renderBotText(template: string, vars: { nome?: string | null; abertura?: string | null }): string {
  return template
    .replace(/\s*\{nome\}/gi, vars.nome ? ` ${vars.nome}` : "")
    .replace(/\{abertura\}/gi, vars.abertura ?? "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ +([!?.,])/g, "$1")
    .trim();
}
