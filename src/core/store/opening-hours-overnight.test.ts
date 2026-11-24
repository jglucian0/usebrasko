import { describe, expect, it } from "vitest";

import { closesNextDay, getStoreStatus, type OpeningHours } from "./opening-hours";

const closed = { enabled: false, open: "00:00", close: "00:00" };
const week = (overrides: Partial<OpeningHours>): OpeningHours => ({
  "0": closed,
  "1": closed,
  "2": closed,
  "3": closed,
  "4": closed,
  "5": closed,
  "6": closed,
  ...overrides,
});

describe("closesNextDay", () => {
  it("marca +1 dia quando o fechamento é menor que a abertura", () => {
    expect(closesNextDay({ enabled: true, open: "18:00", close: "00:30" })).toBe(true);
    expect(closesNextDay({ enabled: true, open: "22:00", close: "02:00" })).toBe(true);
  });
  it("não marca horário normal nem fechamento igual à abertura", () => {
    expect(closesNextDay({ enabled: true, open: "11:00", close: "23:00" })).toBe(false);
    expect(closesNextDay({ enabled: true, open: "18:00", close: "18:00" })).toBe(false);
  });
  it("não marca dia fechado ou horário incompleto", () => {
    expect(closesNextDay({ enabled: false, open: "18:00", close: "00:30" })).toBe(false);
    expect(closesNextDay({ enabled: true, open: "18:00", close: "" })).toBe(false);
  });
});

describe("getStoreStatus com virada de madrugada", () => {
  // Sexta (5) 18:00 → 00:30 de sábado. 2026-05-08 é sexta; BRT = UTC-3.
  const hours = week({ "5": { enabled: true, open: "18:00", close: "00:30" } });
  const at = (iso: string) => getStoreStatus({ openingHours: hours, isOpenOverride: null, now: new Date(iso) });

  it("fica aberta depois da meia-noite, no dia seguinte, até o fechamento", () => {
    expect(at("2026-05-09T03:10:00Z").isOpen).toBe(true); // sáb 00:10 BRT
  });
  it("fecha às 00:30 e não reabre no sábado", () => {
    expect(at("2026-05-09T03:30:00Z").isOpen).toBe(false); // sáb 00:30 BRT
    expect(at("2026-05-09T20:00:00Z").isOpen).toBe(false); // sáb 17:00 BRT
  });
  it("abre na sexta às 18:00 e não antes", () => {
    expect(at("2026-05-08T21:00:00Z").isOpen).toBe(true); // sex 18:00 BRT
    expect(at("2026-05-08T20:59:00Z").isOpen).toBe(false); // sex 17:59 BRT
  });
});
