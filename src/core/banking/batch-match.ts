/**
 * Conciliação N-para-1: vários lançamentos (recebimentos do dia) contra UMA transação do extrato (repasse
 * agregado do Asaas ou da maquininha). Puro e determinístico.
 */
import { businessDaysBetween, type MatchEntry, type MatchOptions, type MatchTx } from "./reconcile-match";

export type BatchValidation =
  | { ok: true; sumCents: number; diffCents: number }
  | { ok: false; code: "INVALID_TX" | "EMPTY" | "DUPLICATE" | "DIRECTION" | "SUM_MISMATCH"; message: string; sumCents: number; diffCents: number };

type BatchEntry = Pick<MatchEntry, "id" | "amountCents" | "direction">;

const toleranceFor = (sumCents: number, options: Pick<MatchOptions, "toleranceCents" | "toleranceBps">) =>
  Math.max(options.toleranceCents ?? 0, Math.round((sumCents * (options.toleranceBps ?? 0)) / 10_000));

/**
 * Valida a seleção: mesmo sentido da transação, sem repetição e soma dentro da tolerância.
 * `diffCents` = valor do extrato − soma dos lançamentos (negativo = o banco pagou menos, ex.: antecipação).
 */
export function validateBatchMatch(input: {
  txAmountCents: number;
  entries: readonly BatchEntry[];
  toleranceCents?: number;
  toleranceBps?: number;
}): BatchValidation {
  const { txAmountCents, entries } = input;
  const sumCents = entries.reduce((sum, e) => sum + e.amountCents, 0);
  const diffCents = Math.abs(txAmountCents) - sumCents;
  const fail = (code: Extract<BatchValidation, { ok: false }>["code"], message: string): BatchValidation => ({ ok: false, code, message, sumCents, diffCents });

  if (txAmountCents === 0 || !Number.isInteger(txAmountCents)) return fail("INVALID_TX", "Transação com valor inválido.");
  if (entries.length === 0) return fail("EMPTY", "Selecione ao menos um lançamento.");
  if (new Set(entries.map((e) => e.id)).size !== entries.length) return fail("DUPLICATE", "Há lançamento repetido na seleção.");
  const direction = txAmountCents > 0 ? "IN" : "OUT";
  if (entries.some((e) => e.direction !== direction)) {
    return fail("DIRECTION", direction === "IN" ? "A transação é uma entrada: selecione só lançamentos de receita." : "A transação é uma saída: selecione só lançamentos de despesa.");
  }
  if (Math.abs(diffCents) > toleranceFor(sumCents, input)) return fail("SUM_MISMATCH", "A soma dos lançamentos não bate com o valor do extrato.");
  return { ok: true, sumCents, diffCents };
}

export type BatchSuggestion = { txId: string; entryIds: string[]; sumCents: number; diffCents: number };

/**
 * Sugere, para cada transação ainda sem par, o conjunto de lançamentos de dias corridos consecutivos (dentro da
 * janela de dias úteis) cuja soma bate com o valor. Prefere soma exata, depois menor diferença, depois menos
 * dias. Cada lançamento entra em no máximo um lote. `skipTxIds` = transações já resolvidas pelo 1 para 1.
 * Só sugere lotes de 2+ lançamentos (um só é trabalho do `suggestMatches`).
 */
export function suggestBatchMatches(
  txs: readonly MatchTx[],
  entries: readonly MatchEntry[],
  options: MatchOptions = {},
  skipTxIds: ReadonlySet<string> = new Set(),
): BatchSuggestion[] {
  const window = options.windowBusinessDays ?? 3;
  const used = new Set<string>();
  const out: BatchSuggestion[] = [];

  for (const tx of [...txs].sort((a, b) => a.id.localeCompare(b.id))) {
    if (skipTxIds.has(tx.id) || tx.amountCents === 0) continue;
    const direction = tx.amountCents > 0 ? "IN" : "OUT";

    const pool = entries
      .filter((e) => e.direction === direction && !used.has(e.id) && businessDaysBetween(tx.postedDate, e.date) <= window)
      .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
    const dates = [...new Set(pool.map((e) => e.date))];

    let best: { entries: MatchEntry[]; diff: number; sum: number; span: number } | null = null;
    for (let i = 0; i < dates.length; i++) {
      for (let j = i; j < dates.length; j++) {
        const group = pool.filter((e) => e.date >= dates[i] && e.date <= dates[j]);
        if (group.length < 2) continue;
        const check = validateBatchMatch({ txAmountCents: tx.amountCents, entries: group, ...options });
        if (!check.ok) continue;
        const span = j - i;
        const rank = [check.diffCents === 0 ? 0 : 1, Math.abs(check.diffCents), span];
        const current = best ? [best.diff === 0 ? 0 : 1, Math.abs(best.diff), best.span] : null;
        const better = !current || rank[0] < current[0] || (rank[0] === current[0] && (rank[1] < current[1] || (rank[1] === current[1] && rank[2] < current[2])));
        if (better) best = { entries: group, diff: check.diffCents, sum: check.sumCents, span };
      }
    }
    if (!best) continue;
    for (const e of best.entries) used.add(e.id);
    out.push({ txId: tx.id, entryIds: best.entries.map((e) => e.id), sumCents: best.sum, diffCents: best.diff });
  }
  return out;
}
