import { MONTH_REGEX } from "@/core/finance/chart-of-accounts";
import { storeDate } from "@/core/finance/ledger-rules";

/** Mês `YYYY-MM` válido (e não futuro); padrão: mês corrente de Brasília (calculado a cada chamada, nunca fixo). */
export function parseMonth(value: string | undefined, now: Date = new Date()): string {
  const current = storeDate(now).slice(0, 7);
  return value && MONTH_REGEX.test(value) && value <= current ? value : current;
}

export function nextMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const name = new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("pt-BR", { month: "long", timeZone: "UTC" });
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} de ${y}`;
}
