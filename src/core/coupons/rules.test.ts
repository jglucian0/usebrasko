import { describe, expect, it } from "vitest";

import { couponScheduleError, formatWeekdays } from "./rules";

// 2026-11-20 é sexta-feira. Brasília = UTC-3.
const at = (isoUtc: string) => new Date(isoUtc);

describe("couponScheduleError", () => {
  it("sem restrição, sempre vale", () => {
    expect(couponScheduleError({ weekdays: null, fromMinute: null, toMinute: null }, at("2026-11-20T15:00:00Z"))).toBeNull();
  });

  it("restringe por dia da semana (horário de Brasília)", () => {
    const fri = { weekdays: [5], fromMinute: null, toMinute: null };
    expect(couponScheduleError(fri, at("2026-11-20T15:00:00Z"))).toBeNull(); // sex 12h
    expect(couponScheduleError(fri, at("2026-11-21T15:00:00Z"))).toMatch(/só sex/); // sáb
    expect(couponScheduleError(fri, at("2026-11-21T01:00:00Z"))).toBeNull(); // sex 22h em Brasília
  });

  it("restringe por horário", () => {
    const w = { weekdays: null, fromMinute: 18 * 60, toMinute: 22 * 60 };
    expect(couponScheduleError(w, at("2026-11-20T22:00:00Z"))).toBeNull(); // 19h
    expect(couponScheduleError(w, at("2026-11-20T15:00:00Z"))).toMatch(/18h às 22h/); // 12h
    expect(couponScheduleError(w, at("2026-11-21T01:00:00Z"))).toMatch(/18h às 22h/); // 22h em ponto já passou
  });

  it("janela que atravessa a meia-noite pertence ao dia em que começou", () => {
    const w = { weekdays: [5], fromMinute: 20 * 60, toMinute: 2 * 60 }; // sexta 20h–02h
    expect(couponScheduleError(w, at("2026-11-21T03:00:00Z"))).toBeNull(); // sáb 00h
    expect(couponScheduleError(w, at("2026-11-22T03:00:00Z"))).not.toBeNull(); // dom 00h
  });
});

describe("formatWeekdays", () => {
  it("formata", () => {
    expect(formatWeekdays(null)).toBe("todos os dias");
    expect(formatWeekdays([5, 1, 3])).toBe("seg, qua e sex");
    expect(formatWeekdays([0])).toBe("dom");
  });
});
