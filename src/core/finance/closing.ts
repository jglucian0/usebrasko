/**
 * Trava de fechamento mensal. `accountingClosedUntil` (`YYYY-MM-DD`) é o último dia já fechado: nada com
 * competência até essa data pode ser criado, editado ou cancelado manualmente. Regra pura.
 */
import { previousMonth } from "./chart-of-accounts";

export const MIN_REOPEN_REASON = 10;

/** Último dia do mês `YYYY-MM` em `YYYY-MM-DD`. */
export function lastDayOfMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const day = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(day).padStart(2, "0")}`;
}

/** Data (`YYYY-MM-DD`) dentro do período já fechado? */
export function isPeriodLocked(date: string, closedUntil: string | null): boolean {
  return closedUntil !== null && date <= closedUntil;
}

export type ClosePlan =
  | { ok: true; closedUntil: string }
  | { ok: false; code: "MONTH_NOT_ENDED" | "ALREADY_CLOSED" | "PREVIOUS_OPEN"; message: string };

/** Fechar um mês: só depois de encerrado, uma vez, e sempre o mês seguinte ao último fechado (sem pular). */
export function planClose(args: { month: string; closedUntil: string | null; today: string }): ClosePlan {
  const end = lastDayOfMonth(args.month);
  if (args.today <= end) return { ok: false, code: "MONTH_NOT_ENDED", message: "O mês ainda não terminou: só dá para fechar depois do último dia." };
  if (args.closedUntil !== null) {
    if (end <= args.closedUntil) return { ok: false, code: "ALREADY_CLOSED", message: "Este mês já está fechado." };
    if (lastDayOfMonth(previousMonth(args.month)) !== args.closedUntil) {
      return { ok: false, code: "PREVIOUS_OPEN", message: "Feche primeiro o mês anterior (não dá para pular meses)." };
    }
  }
  return { ok: true, closedUntil: end };
}

export type ReopenPlan = { ok: true; closedUntil: string | null } | { ok: false; code: "NOT_CLOSED" | "NOT_LAST_CLOSED"; message: string };

/**
 * Reabrir: só o último mês fechado (não deixa buraco aberto no meio). Volta ao estado anterior registrado na
 * auditoria (`previousClosedUntil`, nulo = sem trava); sem registro, ao fim do mês anterior.
 */
export function planReopen(args: { month: string; closedUntil: string | null; previousClosedUntil?: string | null }): ReopenPlan {
  const end = lastDayOfMonth(args.month);
  if (args.closedUntil === null || end > args.closedUntil) return { ok: false, code: "NOT_CLOSED", message: "Este mês não está fechado." };
  if (end !== args.closedUntil) return { ok: false, code: "NOT_LAST_CLOSED", message: "Reabra primeiro os meses mais recentes (só o último mês fechado pode ser reaberto)." };
  const previous = args.previousClosedUntil === undefined ? lastDayOfMonth(previousMonth(args.month)) : args.previousClosedUntil;
  return { ok: true, closedUntil: previous };
}

/** Motivo da reabertura: obrigatório e com conteúdo (a auditoria precisa explicar o porquê). */
export function validateReopenReason(reason: string): boolean {
  return reason.trim().length >= MIN_REOPEN_REASON;
}
