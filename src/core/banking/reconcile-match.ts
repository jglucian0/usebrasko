/**
 * Motor de sugestão de conciliação: cruza transações do extrato com lançamentos do razão. Puro e
 * determinístico; só SUGERE (quem confirma é o dono). Cada lançamento casa no máximo uma transação.
 */

export type MatchTx = { id: string; postedDate: string; amountCents: number };
/** `direction`: IN = entra dinheiro no banco (receita), OUT = sai dinheiro (despesa). `date` = liquidação ou competência. */
export type MatchEntry = { id: string; date: string; amountCents: number; direction: "IN" | "OUT" };

export type MatchOptions = {
  /** Janela de dias úteis (padrão 3). */
  windowBusinessDays?: number;
  /** Diferença máxima de valor em centavos (taxa de antecipação). */
  toleranceCents?: number;
  /** Diferença máxima em pontos-base do valor do lançamento. A maior entre as duas tolerâncias vale. */
  toleranceBps?: number;
};

export type MatchSuggestion = {
  txId: string;
  entryId: string;
  /** Valor do extrato menos valor do lançamento (negativo = banco pagou/recebeu menos). */
  amountDiffCents: number;
  businessDayDiff: number;
  exact: boolean;
};

const DAY_MS = 86_400_000;
const dayNumber = (iso: string) => Math.floor(new Date(`${iso}T00:00:00Z`).getTime() / DAY_MS);
const isWeekend = (n: number) => {
  const dow = new Date(n * DAY_MS).getUTCDay();
  return dow === 0 || dow === 6;
};
/** Fim de semana vale como a segunda-feira seguinte. */
function toBusinessDay(n: number): number {
  let d = n;
  while (isWeekend(d)) d++;
  return d;
}

/** Dias úteis (seg–sex, sem feriados) entre duas datas ISO, sempre positivo. */
export function businessDaysBetween(a: string, b: string): number {
  const [from, to] = [toBusinessDay(dayNumber(a)), toBusinessDay(dayNumber(b))].sort((x, y) => x - y);
  let count = 0;
  for (let d = from + 1; d <= to; d++) if (!isWeekend(d)) count++;
  return count;
}

export function suggestMatches(txs: readonly MatchTx[], entries: readonly MatchEntry[], options: MatchOptions = {}): MatchSuggestion[] {
  const window = options.windowBusinessDays ?? 3;
  const candidates: MatchSuggestion[] = [];

  for (const tx of txs) {
    const direction = tx.amountCents > 0 ? "IN" : "OUT";
    const amount = Math.abs(tx.amountCents);
    for (const entry of entries) {
      if (entry.direction !== direction) continue;
      const businessDayDiff = businessDaysBetween(tx.postedDate, entry.date);
      if (businessDayDiff > window) continue;
      const diff = amount - entry.amountCents;
      const tolerance = Math.max(options.toleranceCents ?? 0, Math.round((entry.amountCents * (options.toleranceBps ?? 0)) / 10_000));
      if (Math.abs(diff) > tolerance) continue;
      candidates.push({ txId: tx.id, entryId: entry.id, amountDiffCents: diff, businessDayDiff, exact: diff === 0 });
    }
  }

  // Melhor primeiro: valor exato, menor diferença, data mais próxima; ids desempatam (determinismo).
  candidates.sort(
    (a, b) =>
      Number(b.exact) - Number(a.exact) ||
      Math.abs(a.amountDiffCents) - Math.abs(b.amountDiffCents) ||
      a.businessDayDiff - b.businessDayDiff ||
      a.txId.localeCompare(b.txId) ||
      a.entryId.localeCompare(b.entryId),
  );

  const usedTx = new Set<string>();
  const usedEntry = new Set<string>();
  const chosen: MatchSuggestion[] = [];
  for (const c of candidates) {
    if (usedTx.has(c.txId) || usedEntry.has(c.entryId)) continue;
    usedTx.add(c.txId);
    usedEntry.add(c.entryId);
    chosen.push(c);
  }
  return chosen.sort((a, b) => a.txId.localeCompare(b.txId));
}
