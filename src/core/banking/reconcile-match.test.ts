import { describe, expect, it } from "vitest";

import { businessDaysBetween, suggestMatches, type MatchEntry, type MatchTx } from "./reconcile-match";

const tx = (id: string, postedDate: string, amountCents: number): MatchTx => ({ id, postedDate, amountCents });
const entry = (id: string, date: string, amountCents: number, direction: "IN" | "OUT" = "OUT"): MatchEntry => ({
  id,
  date,
  amountCents,
  direction,
});

describe("businessDaysBetween", () => {
  it("conta só dias úteis (seg-sex)", () => {
    // 2026-03-06 é sexta, 2026-03-09 é segunda
    expect(businessDaysBetween("2026-03-06", "2026-03-09")).toBe(1);
    expect(businessDaysBetween("2026-03-09", "2026-03-06")).toBe(1);
    expect(businessDaysBetween("2026-03-02", "2026-03-06")).toBe(4);
    expect(businessDaysBetween("2026-03-02", "2026-03-02")).toBe(0);
  });
  it("sábado e domingo valem como o dia útil seguinte", () => {
    expect(businessDaysBetween("2026-03-07", "2026-03-09")).toBe(0);
    expect(businessDaysBetween("2026-03-06", "2026-03-08")).toBe(1);
  });
});

describe("suggestMatches", () => {
  it("casa valor exato dentro de ±3 dias úteis", () => {
    const r = suggestMatches([tx("t1", "2026-03-05", -8990)], [entry("e1", "2026-03-03", 8990)]);
    expect(r).toEqual([{ txId: "t1", entryId: "e1", amountDiffCents: 0, businessDayDiff: 2, exact: true }]);
  });

  it("recusa fora da janela de 3 dias úteis", () => {
    expect(suggestMatches([tx("t1", "2026-03-10", -8990)], [entry("e1", "2026-03-04", 8990)])).toEqual([]);
  });

  it("respeita o sentido: crédito só casa entrada, débito só casa saída", () => {
    expect(suggestMatches([tx("t1", "2026-03-05", 5000)], [entry("e1", "2026-03-05", 5000, "OUT")])).toEqual([]);
    expect(suggestMatches([tx("t1", "2026-03-05", -5000)], [entry("e1", "2026-03-05", 5000, "IN")])).toEqual([]);
    expect(suggestMatches([tx("t1", "2026-03-05", 5000)], [entry("e1", "2026-03-05", 5000, "IN")])).toHaveLength(1);
  });

  it("sem tolerância, valor diferente não casa", () => {
    expect(suggestMatches([tx("t1", "2026-03-05", 9700)], [entry("e1", "2026-03-05", 10000, "IN")])).toEqual([]);
  });

  it("aceita diferença de taxa de antecipação até a tolerância e a informa", () => {
    const r = suggestMatches([tx("t1", "2026-03-05", 9700)], [entry("e1", "2026-03-05", 10000, "IN")], { toleranceBps: 300 });
    expect(r).toEqual([{ txId: "t1", entryId: "e1", amountDiffCents: -300, businessDayDiff: 0, exact: false }]);
  });

  it("tolerância em centavos também vale (a maior das duas)", () => {
    const r = suggestMatches([tx("t1", "2026-03-05", 9950)], [entry("e1", "2026-03-05", 10000, "IN")], { toleranceCents: 50 });
    expect(r).toHaveLength(1);
    expect(suggestMatches([tx("t1", "2026-03-05", 9949)], [entry("e1", "2026-03-05", 10000, "IN")], { toleranceCents: 50 })).toEqual([]);
  });

  it("prefere valor exato a valor aproximado, mesmo mais distante na data", () => {
    const r = suggestMatches(
      [tx("t1", "2026-03-05", 10000)],
      [entry("aprox", "2026-03-05", 10100, "IN"), entry("exato", "2026-03-03", 10000, "IN")],
      { toleranceCents: 200 },
    );
    expect(r).toHaveLength(1);
    expect(r[0].entryId).toBe("exato");
  });

  it("empate de valor: o lançamento mais próximo na data vence", () => {
    const r = suggestMatches([tx("t1", "2026-03-05", -500)], [entry("longe", "2026-03-02", 500), entry("perto", "2026-03-05", 500)]);
    expect(r[0].entryId).toBe("perto");
  });

  it("um lançamento nunca casa duas transações (1 para 1)", () => {
    const r = suggestMatches(
      [tx("t1", "2026-03-05", -500), tx("t2", "2026-03-05", -500)],
      [entry("e1", "2026-03-05", 500)],
    );
    expect(r).toHaveLength(1);
  });

  it("duas transações iguais casam dois lançamentos iguais, sem repetir", () => {
    const r = suggestMatches(
      [tx("t1", "2026-03-05", -500), tx("t2", "2026-03-05", -500)],
      [entry("e1", "2026-03-05", 500), entry("e2", "2026-03-05", 500)],
    );
    expect(r.map((m) => m.entryId).sort()).toEqual(["e1", "e2"]);
    expect(new Set(r.map((m) => m.txId)).size).toBe(2);
  });

  it("é determinístico (mesma entrada, mesma saída)", () => {
    const txs = [tx("t1", "2026-03-05", -500), tx("t2", "2026-03-05", -500)];
    const es = [entry("e1", "2026-03-05", 500), entry("e2", "2026-03-05", 500)];
    expect(suggestMatches(txs, es)).toEqual(suggestMatches([...txs].reverse(), [...es].reverse()));
  });
});
