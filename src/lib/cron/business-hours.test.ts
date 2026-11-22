import { describe, expect, it } from "vitest";

import { CRON_WINDOWS, isWithinBrtWindow } from "./business-hours";

/** Horário de Brasília (UTC-3, sem horário de verão). */
const brt = (hour: number, minute = 0) => new Date(Date.UTC(2026, 10, 21, hour + 3, minute));

describe("isWithinBrtWindow", () => {
  it("janela simples (10:00–21:59): limites inclusivo/exclusivo", () => {
    const w = CRON_WINDOWS.whatsappFollowups;
    expect(isWithinBrtWindow(brt(9, 59), w)).toBe(false);
    expect(isWithinBrtWindow(brt(10, 0), w)).toBe(true);
    expect(isWithinBrtWindow(brt(21, 59), w)).toBe(true);
    expect(isWithinBrtWindow(brt(22, 0), w)).toBe(false);
    expect(isWithinBrtWindow(brt(3, 0), w)).toBe(false);
  });

  it("janela que atravessa a meia-noite (17:00–01:59)", () => {
    const w = CRON_WINDOWS.saiposRetry;
    expect(isWithinBrtWindow(brt(16, 59), w)).toBe(false);
    expect(isWithinBrtWindow(brt(17, 0), w)).toBe(true);
    expect(isWithinBrtWindow(brt(23, 59), w)).toBe(true);
    expect(isWithinBrtWindow(brt(24, 30), w)).toBe(true); // 00:30
    expect(isWithinBrtWindow(brt(25, 59), w)).toBe(true); // 01:59
    expect(isWithinBrtWindow(brt(26, 0), w)).toBe(false); // 02:00
    expect(isWithinBrtWindow(brt(5, 0), w)).toBe(false);
  });

  it("usa o fuso de São Paulo, não UTC (20:30 UTC = 17:30 BRT)", () => {
    expect(isWithinBrtWindow(new Date("2026-11-21T20:30:00Z"), CRON_WINDOWS.saiposRetry)).toBe(true);
    expect(isWithinBrtWindow(new Date("2026-11-21T17:30:00Z"), CRON_WINDOWS.saiposRetry)).toBe(false);
  });
});
