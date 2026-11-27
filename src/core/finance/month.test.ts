import { describe, expect, it } from "vitest";

import { parseMonth } from "./month";

const nov2026 = new Date("2026-11-26T15:00:00Z");

describe("parseMonth (mês padrão da DRE e dos lançamentos)", () => {
  it("sem parâmetro usa o mês corrente", () => {
    expect(parseMonth(undefined, nov2026)).toBe("2026-11");
  });
  it("valor inválido ou futuro cai no mês corrente", () => {
    expect(parseMonth("abc", nov2026)).toBe("2026-11");
    expect(parseMonth("2027-01", nov2026)).toBe("2026-11");
  });
  it("mês passado válido é respeitado", () => {
    expect(parseMonth("2026-03", nov2026)).toBe("2026-03");
  });
  it("virada de mês em Brasília (01h UTC do dia 1º ainda é o mês anterior)", () => {
    expect(parseMonth(undefined, new Date("2026-12-01T01:00:00Z"))).toBe("2026-11");
    expect(parseMonth(undefined, new Date("2026-12-01T04:00:00Z"))).toBe("2026-12");
  });
});
