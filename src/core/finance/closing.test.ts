import { describe, expect, it } from "vitest";

import {
  isPeriodLocked,
  lastDayOfMonth,
  planClose,
  planReopen,
  validateReopenReason,
} from "./closing";

describe("lastDayOfMonth", () => {
  it("fim do mês, inclusive fevereiro bissexto", () => {
    expect(lastDayOfMonth("2026-01")).toBe("2026-01-31");
    expect(lastDayOfMonth("2026-02")).toBe("2026-02-28");
    expect(lastDayOfMonth("2028-02")).toBe("2028-02-29");
    expect(lastDayOfMonth("2026-04")).toBe("2026-04-30");
  });
});

describe("isPeriodLocked", () => {
  it("bloqueia datas menores ou iguais à data de fechamento", () => {
    expect(isPeriodLocked("2026-03-31", "2026-03-31")).toBe(true);
    expect(isPeriodLocked("2026-03-01", "2026-03-31")).toBe(true);
    expect(isPeriodLocked("2026-04-01", "2026-03-31")).toBe(false);
  });
  it("sem fechamento nada é bloqueado", () => {
    expect(isPeriodLocked("2020-01-01", null)).toBe(false);
  });
});

describe("planClose", () => {
  const today = "2026-05-10";

  it("fecha um mês já encerrado e grava o último dia como data de fechamento", () => {
    expect(planClose({ month: "2026-04", closedUntil: null, today })).toEqual({ ok: true, closedUntil: "2026-04-30" });
  });

  it("não fecha o mês corrente nem futuro (ainda aceita lançamentos)", () => {
    expect(planClose({ month: "2026-05", closedUntil: null, today })).toMatchObject({ ok: false, code: "MONTH_NOT_ENDED" });
    expect(planClose({ month: "2026-06", closedUntil: null, today })).toMatchObject({ ok: false, code: "MONTH_NOT_ENDED" });
  });

  it("fecha o último dia do mês só depois dele (no próprio dia 31 ainda não)", () => {
    expect(planClose({ month: "2026-04", closedUntil: null, today: "2026-04-30" })).toMatchObject({ ok: false });
    expect(planClose({ month: "2026-04", closedUntil: null, today: "2026-05-01" }).ok).toBe(true);
  });

  it("não fecha mês já fechado", () => {
    expect(planClose({ month: "2026-03", closedUntil: "2026-04-30", today })).toMatchObject({ ok: false, code: "ALREADY_CLOSED" });
    expect(planClose({ month: "2026-04", closedUntil: "2026-04-30", today })).toMatchObject({ ok: false, code: "ALREADY_CLOSED" });
  });

  it("não deixa pular meses: só fecha o mês seguinte ao último fechado", () => {
    expect(planClose({ month: "2026-04", closedUntil: "2026-02-28", today })).toMatchObject({ ok: false, code: "PREVIOUS_OPEN" });
    expect(planClose({ month: "2026-03", closedUntil: "2026-02-28", today })).toEqual({ ok: true, closedUntil: "2026-03-31" });
  });

  it("sem nenhum fechamento anterior qualquer mês encerrado pode ser o primeiro", () => {
    expect(planClose({ month: "2025-11", closedUntil: null, today }).ok).toBe(true);
  });
});

describe("planReopen", () => {
  it("reabre o mês voltando a data de fechamento para o fim do mês anterior", () => {
    expect(planReopen({ month: "2026-04", closedUntil: "2026-04-30" })).toEqual({ ok: true, closedUntil: "2026-03-31" });
  });

  it("só reabre o último mês fechado (não deixa buraco aberto no meio)", () => {
    expect(planReopen({ month: "2026-03", closedUntil: "2026-04-30" })).toMatchObject({ ok: false, code: "NOT_LAST_CLOSED" });
  });

  it("mês que não está fechado não reabre", () => {
    expect(planReopen({ month: "2026-05", closedUntil: "2026-04-30" })).toMatchObject({ ok: false, code: "NOT_CLOSED" });
    expect(planReopen({ month: "2026-05", closedUntil: null })).toMatchObject({ ok: false, code: "NOT_CLOSED" });
  });

  it("usa o estado anterior registrado na auditoria quando houver (primeiro fechamento volta a sem trava)", () => {
    expect(planReopen({ month: "2026-04", closedUntil: "2026-04-30", previousClosedUntil: null })).toEqual({ ok: true, closedUntil: null });
    expect(planReopen({ month: "2026-04", closedUntil: "2026-04-30", previousClosedUntil: "2026-02-28" })).toEqual({ ok: true, closedUntil: "2026-02-28" });
  });

  it("virada de ano", () => {
    expect(planReopen({ month: "2026-01", closedUntil: "2026-01-31" })).toEqual({ ok: true, closedUntil: "2025-12-31" });
  });
});

describe("validateReopenReason", () => {
  it("exige motivo de pelo menos 10 caracteres úteis", () => {
    expect(validateReopenReason("   curto ")).toBe(false);
    expect(validateReopenReason("Nota fiscal lançada errada")).toBe(true);
    expect(validateReopenReason("")).toBe(false);
  });
});
