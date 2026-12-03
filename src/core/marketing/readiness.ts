/** "O envio automático está funcionando nesta loja?" respondido com fatos. Regra PURA, usada pelo dono e pelo operador. */
import type { DeliveryTotals } from "./delivery";

export type ReadinessLevel = "OK" | "WARN" | "DOWN" | "OFF";
export type ReadinessItem = { id: "number" | "campaign" | "templates" | "run" | "delivery"; label: string; level: ReadinessLevel; detail: string };

export type LastRun = { at: Date; reason: string | null; candidates: number; sent: number; skipped: number; failed: number; lastSentAt: Date | null };

export type ReadinessFacts = {
  number: "OWN" | "SERVER" | "NONE";
  tokenRefused: boolean;
  campaignEnabled: boolean;
  /** Títulos dos modelos sem nome configurado no servidor. */
  missingTemplates: string[];
  lastRun: LastRun | null;
  totals: DeliveryTotals;
  /** Envio mais antigo ainda sem nenhuma confirmação (nulo = nenhum). */
  oldestUnconfirmedAt: Date | null;
};

/** Sem confirmação depois disto, o webhook provavelmente não está entregando os status. */
export const CONFIRMATION_GRACE_MS = 60 * 60 * 1000;
const HIGH_FAILURE_RATE = 0.3;

const RUN_REASONS: Record<string, string> = {
  DISABLED: "campanha desligada",
  OUTSIDE_SEND_HOURS: "fora do horário de envio configurado",
  STORE_CLOSED: "loja fechada",
  NO_STORE: "loja sem configuração",
  NO_CANDIDATES: "nenhum cliente no perfil da campanha agora",
  DAILY_LIMIT: "limite diário já atingido",
};

export function runResultText(run: LastRun): string {
  if (run.reason) return RUN_REASONS[run.reason] ?? run.reason;
  if (run.candidates === 0) return "nenhum cliente elegível agora";
  return `${run.candidates} cliente(s) elegível(is), ${run.sent} enviada(s), ${run.skipped} em espera, ${run.failed} com falha`;
}

const when = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export function evaluateReadiness(facts: ReadinessFacts, now: Date = new Date()): { level: ReadinessLevel; headline: string; items: ReadinessItem[] } {
  const items: ReadinessItem[] = [];
  const add = (id: ReadinessItem["id"], label: string, level: ReadinessLevel, detail: string) => items.push({ id, label, level, detail });

  if (facts.number === "NONE") add("number", "Número de WhatsApp", "DOWN", "Sem número conectado: nenhuma mensagem automática sai.");
  else if (facts.tokenRefused) add("number", "Número de WhatsApp", "DOWN", "A Meta recusou o token deste número. Nada é enviado até trocar o token.");
  else add("number", "Número de WhatsApp", "OK", facts.number === "OWN" ? "Número próprio conectado." : "Número do servidor.");

  add("campaign", "Resgate automático", facts.campaignEnabled ? "OK" : "OFF", facts.campaignEnabled ? "Ligado." : "Desligado em Marketing → Resgate Automático.");

  add(
    "templates",
    "Modelos fora das 24 h",
    facts.missingTemplates.length ? "WARN" : "OK",
    facts.missingTemplates.length
      ? `Sem modelo configurado: ${facts.missingTemplates.join(", ")}. Esses avisos só saem para quem falou com a loja nas últimas 24 h.`
      : "Todos configurados.",
  );

  if (!facts.lastRun) {
    add("run", "Última verificação", facts.campaignEnabled ? "WARN" : "OFF", "O agendador ainda não passou por esta loja (ele roda no horário de funcionamento).");
  } else {
    const sentNote = facts.lastRun.lastSentAt ? ` Último envio em ${when.format(facts.lastRun.lastSentAt)}.` : "";
    add("run", "Última verificação", facts.lastRun.failed > 0 ? "WARN" : "OK", `${when.format(facts.lastRun.at)}: ${runResultText(facts.lastRun)}.${sentNote}`);
  }

  const t = facts.totals;
  const unconfirmedTooLong = facts.oldestUnconfirmedAt !== null && now.getTime() - facts.oldestUnconfirmedAt.getTime() > CONFIRMATION_GRACE_MS;
  if (t.accepted === 0) add("delivery", "Entrega confirmada", "OFF", "Nenhum envio nos últimos 30 dias.");
  else if (t.confirmed === 0 && unconfirmedTooLong) {
    add("delivery", "Entrega confirmada", "DOWN", `${t.accepted} mensagem(ns) aceita(s), mas a Meta não devolveu nenhuma confirmação. Confira o webhook (campo "messages") do app desta conta.`);
  } else if (t.confirmed === 0) add("delivery", "Entrega confirmada", "WARN", "Aguardando a primeira confirmação da Meta.");
  else {
    const high = t.failed / t.accepted > HIGH_FAILURE_RATE;
    add("delivery", "Entrega confirmada", high ? "WARN" : "OK", `${t.delivered} de ${t.accepted} entregue(s), ${t.failed} com falha.`);
  }

  if (facts.number === "NONE") return { level: "OFF", headline: "Sem WhatsApp: o envio automático está parado.", items };
  const level: ReadinessLevel = items.some((i) => i.level === "DOWN") ? "DOWN" : items.some((i) => i.level === "WARN") ? "WARN" : "OK";
  const headline = level === "DOWN" ? "O envio automático não está chegando." : level === "WARN" ? "Funciona com ressalvas." : "Funcionando.";
  return { level, headline, items };
}
