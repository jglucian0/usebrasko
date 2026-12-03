/**
 * Regras puras dos alertas ao operador: quando um agendamento está parado, o que a resposta da Meta significa, quem
 * recebe o e-mail e como ele é escrito.
 */
import { parseSuperAdminUsers } from "./access";

export type AlertKind = "META_TOKEN" | "WEBHOOK" | "PRINT" | "CRON";

/** Problema que continua aberto volta a ser avisado depois deste tempo; antes disso, silêncio. */
export const ALERT_RENOTIFY_MS = 24 * 60 * 60_000;
/** Alerta de acontecimento (webhook recusado) que não se repete neste tempo é dado como resolvido. */
export const EVENT_ALERT_TTL_MS = 24 * 60 * 60_000;
/** Agendamento sem rodar há mais que isto, com o outro rodando o tempo todo, está parado. */
export const CRON_STALE_MS = 30 * 60_000;
/** Intervalo entre testes dos tokens da Meta (chamada externa por loja). */
export const TOKEN_CHECK_EVERY_MS = 60 * 60_000;
/** Computador da impressora calado há este tempo, com a loja aberta, é problema. */
export const PRINT_SILENT_MS = 15 * 60_000;
/** Depois deste tempo calado o computador é tratado como desativado (não avisa para sempre). */
export const PRINT_ABANDONED_MS = 7 * 24 * 60 * 60_000;
/** Comanda esperando na fila há este tempo está presa. */
export const PRINT_STUCK_MS = 10 * 60_000;

export type Beat = { lastRunAt: Date; streakStartedAt: Date };

/**
 * O agendamento vizinho parou? Só afirma quando quem olha está rodando sem falhas há `CRON_STALE_MS` (no começo do
 * expediente o último registro é o de ontem e isso não é falha) e quando era esperado que o vizinho rodasse.
 */
export function isPeerCronStale(input: { self: Beat; peer: Beat | null; expected: boolean; now: Date }): boolean {
  const { self, peer, expected, now } = input;
  if (!expected || !peer) return false;
  if (now.getTime() - self.streakStartedAt.getTime() < CRON_STALE_MS) return false;
  return now.getTime() - peer.lastRunAt.getTime() > CRON_STALE_MS;
}

export type TokenVerdict = "OK" | "REFUSED" | "UNKNOWN";

/** Só a recusa explícita conta. Instabilidade, limite de chamadas ou erro 5xx não viram alerta nem apagam um. */
export function classifyMetaTokenResponse(status: number, body: string): TokenVerdict {
  if (status >= 200 && status < 300) return "OK";
  let code: unknown;
  try {
    code = (JSON.parse(body) as { error?: { code?: unknown } }).error?.code;
  } catch {
    code = undefined;
  }
  /* 190 = token inválido ou vencido; 10 e 200 = sem permissão; 100 = o ID do número não é desse token. */
  if (status === 401 || status === 403 || code === 190 || code === 10 || code === 200 || code === 100) return "REFUSED";
  return "UNKNOWN";
}

/** `OPERATOR_ALERT_EMAILS` (e-mails separados por vírgula); sem ela, os próprios operadores. */
export function operatorAlertRecipients(env: Record<string, string | undefined>): string[] {
  const explicit = (env.OPERATOR_ALERT_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter((e) => /^[^\s@:]+@[^\s@:]+\.[^\s@:]+$/.test(e));
  return explicit.length > 0 ? explicit : parseSuperAdminUsers(env.SUPER_ADMIN_USERS).map((u) => u.email);
}

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function buildAlertEmail(
  alerts: { message: string; tenantSlug: string | null }[],
  options: { environment?: string; panelUrl?: string | null },
): { subject: string; text: string; html: string } {
  const lines = alerts.map((a) => (a.tenantSlug ? `${a.tenantSlug}: ${a.message}` : a.message));
  const prefix = options.environment && options.environment !== "production" ? `[${options.environment}] ` : "";
  const subject = `${prefix}Brasko: ${alerts.length === 1 ? "1 problema precisa" : `${alerts.length} problemas precisam`} de atenção`;
  const footer = options.panelUrl ? `Detalhes: ${options.panelUrl}` : "Detalhes na aba Saúde da área do operador.";
  return {
    subject,
    text: `${lines.map((l) => `- ${l}`).join("\n")}\n\n${footer}`,
    html: `<ul>${lines.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul><p>${escapeHtml(footer)}</p>`,
  };
}
