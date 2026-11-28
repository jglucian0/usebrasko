import type { OpeningHours } from "./opening-hours";

const DAY_NAMES: Record<string, string> = {
  "0": "Domingo",
  "1": "Segunda",
  "2": "Terça",
  "3": "Quarta",
  "4": "Quinta",
  "5": "Sexta",
  "6": "Sábado",
};

/** Segunda a domingo, a ordem em que a semana é lida. */
const WEEK_ORDER = ["1", "2", "3", "4", "5", "6", "0"] as const;

/** "18:30" -> "18h30"; "18:00" -> "18h". */
export function formatClock(value: string): string {
  const [h, m] = value.split(":");
  const hour = String(Number(h));
  return m && Number(m) !== 0 ? `${hour}h${m}` : `${hour}h`;
}

type Group = { days: string[]; key: string; text: string };

function groupLabel(days: string[]): string {
  const names = days.map((d) => DAY_NAMES[d]);
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} e ${names[1]}`;
  return `${names[0]} a ${names[names.length - 1]}`;
}

/**
 * Horário em linhas curtas para o rodapé e a página de links: dias seguidos com o mesmo horário viram uma linha
 * ("Terça a Domingo: 18h30 às 23h30") e os fechados vão juntos ("Segunda: Fechado").
 */
export function summarizeOpeningHours(hours: OpeningHours): string[] {
  const groups: Group[] = [];
  for (const day of WEEK_ORDER) {
    const d = hours[day];
    const key = d?.enabled ? `${d.open}-${d.close}` : "closed";
    const text = d?.enabled ? `${formatClock(d.open)} às ${formatClock(d.close)}` : "Fechado";
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.days.push(day);
    else groups.push({ days: [day], key, text });
  }
  const open = groups.filter((g) => g.key !== "closed").map((g) => `${groupLabel(g.days)}: ${g.text}`);
  const closed = groups.filter((g) => g.key === "closed").map((g) => `${groupLabel(g.days)}: ${g.text}`);
  return [...open, ...closed];
}
