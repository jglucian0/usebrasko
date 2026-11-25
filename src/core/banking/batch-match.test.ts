import { describe, expect, it } from "vitest";

import { suggestBatchMatches, validateBatchMatch } from "./batch-match";
import type { MatchEntry } from "./reconcile-match";

const e = (id: string, date: string, amountCents: number, direction: "IN" | "OUT" = "IN"): MatchEntry => ({ id, date, amountCents, direction });

describe("validateBatchMatch", () => {
  const entries = [e("a", "2026-03-02", 3000), e("b", "2026-03-02", 4500), e("c", "2026-03-03", 2500)];

  it("soma exata dos lançamentos = valor do extrato", () => {
    expect(validateBatchMatch({ txAmountCents: 10000, entries })).toEqual({ ok: true, sumCents: 10000, diffCents: 0 });
  });

  it("aceita diferença dentro da tolerância em %", () => {
    // extrato menor por taxa de antecipação de 2%
    const r = validateBatchMatch({ txAmountCents: 9800, entries, toleranceBps: 200 });
    expect(r).toEqual({ ok: true, sumCents: 10000, diffCents: -200 });
  });

  it("aceita diferença dentro da tolerância em centavos", () => {
    expect(validateBatchMatch({ txAmountCents: 9950, entries, toleranceCents: 50 }).ok).toBe(true);
    expect(validateBatchMatch({ txAmountCents: 9949, entries, toleranceCents: 50 }).ok).toBe(false);
  });

  it("recusa soma fora da tolerância, informando a diferença", () => {
    const r = validateBatchMatch({ txAmountCents: 9000, entries });
    expect(r).toMatchObject({ ok: false, code: "SUM_MISMATCH", sumCents: 10000, diffCents: -1000 });
  });

  it("a tolerância em % é sobre a soma dos lançamentos", () => {
    expect(validateBatchMatch({ txAmountCents: 9900, entries, toleranceBps: 100 }).ok).toBe(true);
    expect(validateBatchMatch({ txAmountCents: 9899, entries, toleranceBps: 100 }).ok).toBe(false);
  });

  it("exige ao menos um lançamento", () => {
    expect(validateBatchMatch({ txAmountCents: 100, entries: [] })).toMatchObject({ ok: false, code: "EMPTY" });
  });

  it("recusa lançamento repetido na seleção", () => {
    expect(validateBatchMatch({ txAmountCents: 6000, entries: [e("a", "2026-03-02", 3000), e("a", "2026-03-02", 3000)] })).toMatchObject({ ok: false, code: "DUPLICATE" });
  });

  it("todos precisam ter o mesmo sentido da transação", () => {
    expect(validateBatchMatch({ txAmountCents: 5500, entries: [e("a", "2026-03-02", 3000), e("b", "2026-03-02", 2500, "OUT")] })).toMatchObject({ ok: false, code: "DIRECTION" });
    // débito do extrato (negativo) só casa saídas
    expect(validateBatchMatch({ txAmountCents: -3000, entries: [e("a", "2026-03-02", 3000, "IN")] })).toMatchObject({ ok: false, code: "DIRECTION" });
    expect(validateBatchMatch({ txAmountCents: -3000, entries: [e("a", "2026-03-02", 3000, "OUT")] }).ok).toBe(true);
  });

  it("transação de valor zero é inválida", () => {
    expect(validateBatchMatch({ txAmountCents: 0, entries })).toMatchObject({ ok: false });
  });
});

describe("suggestBatchMatches", () => {
  it("sugere o conjunto de lançamentos do mesmo dia que soma o repasse", () => {
    const r = suggestBatchMatches(
      [{ id: "t1", postedDate: "2026-03-04", amountCents: 10000 }],
      [e("a", "2026-03-03", 3000), e("b", "2026-03-03", 7000), e("z", "2026-03-03", 123, "OUT"), e("far", "2026-02-01", 5000)],
    );
    expect(r).toEqual([{ txId: "t1", entryIds: ["a", "b"], sumCents: 10000, diffCents: 0 }]);
  });

  it("junta dias seguidos quando um dia só não fecha (repasse de fim de semana)", () => {
    const r = suggestBatchMatches(
      [{ id: "t1", postedDate: "2026-03-09", amountCents: 9000 }],
      [e("a", "2026-03-06", 4000), e("b", "2026-03-07", 2000), e("c", "2026-03-08", 3000)],
    );
    expect(r[0].entryIds).toEqual(["a", "b", "c"]);
  });

  it("respeita a tolerância", () => {
    const entries = [e("a", "2026-03-03", 5000), e("b", "2026-03-03", 5000)];
    const tx = [{ id: "t1", postedDate: "2026-03-04", amountCents: 9800 }];
    expect(suggestBatchMatches(tx, entries)).toEqual([]);
    expect(suggestBatchMatches(tx, entries, { toleranceBps: 200 })).toHaveLength(1);
  });

  it("não sugere para débito do extrato com lançamentos de entrada e ignora transações já tratadas pelo 1 para 1", () => {
    expect(suggestBatchMatches([{ id: "t1", postedDate: "2026-03-04", amountCents: -5000 }], [e("a", "2026-03-03", 5000)])).toEqual([]);
    expect(
      suggestBatchMatches([{ id: "t1", postedDate: "2026-03-04", amountCents: 5000 }], [e("a", "2026-03-03", 5000)], {}, new Set(["t1"])),
    ).toEqual([]);
  });

  it("um lançamento nunca entra em dois lotes sugeridos", () => {
    const entries = [e("a", "2026-03-03", 2000), e("b", "2026-03-03", 3000)];
    const r = suggestBatchMatches(
      [
        { id: "t1", postedDate: "2026-03-04", amountCents: 5000 },
        { id: "t2", postedDate: "2026-03-04", amountCents: 5000 },
      ],
      entries,
    );
    expect(r).toHaveLength(1);
  });

  it("lote de um único lançamento não é lote (o 1 para 1 já cobre)", () => {
    expect(suggestBatchMatches([{ id: "t1", postedDate: "2026-03-04", amountCents: 3000 }], [e("a", "2026-03-03", 3000)])).toEqual([]);
  });
});
