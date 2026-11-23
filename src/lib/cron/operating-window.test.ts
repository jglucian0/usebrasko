import { describe, expect, it } from "vitest";

import type { OpeningHours } from "@/core/store/opening-hours";

import { isInOperatingWindow, isOpenWithMargin, WINDOW_PROFILES } from "./operating-window";

const day = (open: string, close: string) => ({ enabled: true, open, close });
const closed = { enabled: false, open: "18:00", close: "23:00" };

/** Dom fechado=não; Ter (2) fechada; sexta (5) vira a madrugada. */
const hours: OpeningHours = {
  "0": day("18:00", "23:00"),
  "1": day("18:00", "23:00"),
  "2": closed,
  "3": day("18:00", "23:00"),
  "4": day("18:00", "23:00"),
  "5": day("18:00", "02:00"),
  "6": day("18:00", "23:00"),
};
const schedule = { openingHours: hours, isOpenOverride: null as boolean | null };

/** 2026-11-23 é segunda. Horário de Brasília (UTC-3). */
const at = (dayOfMonth: number, hour: number, minute = 0) => new Date(Date.UTC(2026, 10, dayOfMonth, hour + 3, minute));
const MON = 23, TUE = 24, WED = 25, FRI = 27, SAT = 28;

describe("isInOperatingWindow", () => {
  it("dia fechado (terça): nenhum job precisa do banco acordado", () => {
    for (const profile of Object.values(WINDOW_PROFILES)) {
      expect(isInOperatingWindow(schedule, at(TUE, 19), profile)).toBe(false);
      expect(isInOperatingWindow(schedule, at(TUE, 12), profile)).toBe(false);
    }
  });

  it("se o dono mudar o dia fechado, a trava acompanha (segunda fechada, terça aberta)", () => {
    const swapped: OpeningHours = { ...hours, "1": closed, "2": day("18:00", "23:00") };
    const s = { openingHours: swapped, isOpenOverride: null };
    expect(isInOperatingWindow(s, at(MON, 19), WINDOW_PROFILES.health)).toBe(false);
    expect(isInOperatingWindow(s, at(TUE, 19), WINDOW_PROFILES.health)).toBe(true);
  });

  it("health acorda o banco 15 min antes de abrir e para ao fechar", () => {
    expect(isInOperatingWindow(schedule, at(WED, 17, 40), WINDOW_PROFILES.health)).toBe(false);
    expect(isInOperatingWindow(schedule, at(WED, 17, 50), WINDOW_PROFILES.health)).toBe(true);
    expect(isInOperatingWindow(schedule, at(WED, 22, 59), WINDOW_PROFILES.health)).toBe(true);
    expect(isInOperatingWindow(schedule, at(WED, 23, 30), WINDOW_PROFILES.health)).toBe(false);
  });

  it("saipos-retry e followups seguem rodando por um tempo depois de fechar (pedidos em trânsito)", () => {
    expect(isInOperatingWindow(schedule, at(WED, 23, 30), WINDOW_PROFILES.saiposRetry)).toBe(true);
    expect(isInOperatingWindow(schedule, at(26, 1, 0), WINDOW_PROFILES.saiposRetry)).toBe(false);
    expect(isInOperatingWindow(schedule, at(WED, 24, 20), WINDOW_PROFILES.whatsappFollowups)).toBe(true);
    expect(isInOperatingWindow(schedule, at(WED, 24, 40), WINDOW_PROFILES.whatsappFollowups)).toBe(false);
  });

  it("noite longa (sexta fecha às 02:00): a janela acompanha a madrugada de sábado", () => {
    expect(isInOperatingWindow(schedule, at(SAT, 1, 0), WINDOW_PROFILES.health)).toBe(true);
    expect(isInOperatingWindow(schedule, at(SAT, 2, 30), WINDOW_PROFILES.saiposRetry)).toBe(true);
    expect(isInOperatingWindow(schedule, at(SAT, 3, 30), WINDOW_PROFILES.saiposRetry)).toBe(false);
    expect(isInOperatingWindow(schedule, at(FRI, 2, 30), WINDOW_PROFILES.health)).toBe(false); // quinta fecha 23:00
  });

  it("loja aberta à força (override true) mantém tudo ligado, mesmo no dia fechado", () => {
    const s = { openingHours: hours, isOpenOverride: true };
    expect(isInOperatingWindow(s, at(TUE, 19), WINDOW_PROFILES.health)).toBe(true);
  });

  it("fechada à força (override false) não derruba a janela: segue o horário cadastrado", () => {
    const s = { openingHours: hours, isOpenOverride: false };
    expect(isInOperatingWindow(s, at(WED, 20), WINDOW_PROFILES.saiposRetry)).toBe(true);
  });

  it("rastreio do funil abre 1 h antes e fecha 30 min depois", () => {
    expect(isInOperatingWindow(schedule, at(WED, 17, 10), WINDOW_PROFILES.track)).toBe(true);
    expect(isInOperatingWindow(schedule, at(WED, 16, 50), WINDOW_PROFILES.track)).toBe(false);
    expect(isInOperatingWindow(schedule, at(WED, 23, 20), WINDOW_PROFILES.track)).toBe(true);
    expect(isInOperatingWindow(schedule, at(WED, 23, 40), WINDOW_PROFILES.track)).toBe(false);
  });
});


describe("isOpenWithMargin", () => {
  const hours = (open: string, close: string) =>
    Object.fromEntries(Array.from({ length: 7 }, (_, d) => [String(d), { enabled: true, open, close }])) as never;
  // 2026-01-07 (quarta) em Brasília = UTC-3
  const at = (hhmm: string) => new Date(`2026-01-07T${hhmm}:00-03:00`);
  const schedule = { openingHours: hours("18:00", "23:00"), isOpenOverride: null };

  it("aberta com folga de sobra", () => {
    expect(isOpenWithMargin(schedule, at("20:00"), 30)).toBe(true);
  });

  it("faltando menos de 30 min para fechar não vale", () => {
    expect(isOpenWithMargin(schedule, at("22:40"), 30)).toBe(false);
    expect(isOpenWithMargin(schedule, at("22:29"), 30)).toBe(true);
  });

  it("fechada não vale", () => {
    expect(isOpenWithMargin(schedule, at("15:00"), 30)).toBe(false);
  });

  it("aberta à força vale sem limite; fechada à força não vale", () => {
    expect(isOpenWithMargin({ ...schedule, isOpenOverride: true }, at("22:55"), 30)).toBe(true);
    expect(isOpenWithMargin({ ...schedule, isOpenOverride: false }, at("20:00"), 30)).toBe(false);
  });
});
