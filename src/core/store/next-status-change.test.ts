import { describe, expect, it } from "vitest";

import { nextStatusChange, getStoreStatus, type OpeningHours } from "./opening-hours";

const day = (enabled: boolean, open = "09:00", close = "18:00") => ({ enabled, open, close });
/** Segunda a sábado 09:00–18:00; domingo fechado (a loja da conversa). */
const nineToSix: OpeningHours = { "0": day(false), "1": day(true), "2": day(true), "3": day(true), "4": day(true), "5": day(true), "6": day(true) };

/** Hora de Brasília (UTC-3) em 30/11/2026 (segunda-feira). */
const brt = (h: number, m = 0, plusDays = 0) => new Date(Date.UTC(2026, 10, 30 + plusDays, h + 3, m));
const iso = (d: Date | null) => d?.toISOString() ?? null;

describe("nextStatusChange", () => {
  it("antes de abrir: o próximo evento é a abertura de hoje (09:00)", () => {
    expect(iso(nextStatusChange(nineToSix, brt(7, 30)))).toBe(iso(brt(9, 0)));
  });

  it("aberta: o próximo evento é o fechamento (18:00)", () => {
    expect(iso(nextStatusChange(nineToSix, brt(10, 15)))).toBe(iso(brt(18, 0)));
  });

  it("depois de fechar: o próximo evento é a abertura de amanhã", () => {
    expect(iso(nextStatusChange(nineToSix, brt(18, 30)))).toBe(iso(brt(9, 0, 1)));
  });

  it("sábado à noite com domingo fechado: abre só na segunda", () => {
    const saturday = new Date(Date.UTC(2026, 11, 5, 21, 30)); // sábado 05/12 18:30 BRT
    expect(iso(nextStatusChange(nineToSix, saturday))).toBe(iso(new Date(Date.UTC(2026, 11, 7, 12, 0)))); // segunda 07/12 09:00 BRT
  });

  it("no instante exato da abertura o próximo evento é o fechamento (não repete a abertura)", () => {
    expect(iso(nextStatusChange(nineToSix, brt(9, 0)))).toBe(iso(brt(18, 0)));
  });

  it("os segundos do relógio não deslocam o instante", () => {
    const withSeconds = new Date(brt(8, 59).getTime() + 42_000);
    expect(iso(nextStatusChange(nineToSix, withSeconds))).toBe(iso(brt(9, 0)));
  });

  it("janela que vira a madrugada fecha no dia seguinte", () => {
    const night: OpeningHours = { ...nineToSix, "1": day(true, "18:00", "01:00") };
    expect(iso(nextStatusChange(night, brt(19, 0)))).toBe(iso(brt(1, 0, 1)));
  });

  it("o horário calculado é coerente com getStoreStatus: logo antes está no estado antigo, no instante já mudou", () => {
    for (const start of [brt(7, 0), brt(12, 0), brt(18, 40), brt(23, 0)]) {
      const before = getStoreStatus({ openingHours: nineToSix, isOpenOverride: null, now: start }).isOpen;
      const change = nextStatusChange(nineToSix, start)!;
      const justBefore = getStoreStatus({ openingHours: nineToSix, isOpenOverride: null, now: new Date(change.getTime() - 60_000) }).isOpen;
      const at = getStoreStatus({ openingHours: nineToSix, isOpenOverride: null, now: change }).isOpen;
      expect(justBefore).toBe(before);
      expect(at).toBe(!before);
    }
  });

  it("nunca muda: sem dia habilitado ou aberta 24 h", () => {
    const none: OpeningHours = { "0": day(false), "1": day(false), "2": day(false), "3": day(false), "4": day(false), "5": day(false), "6": day(false) };
    expect(nextStatusChange(none, brt(10))).toBeNull();
    const always = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [String(i), day(true, "00:00", "23:59")])) as OpeningHours;
    // 00:00–23:59 fecha por um minuto por dia: ainda muda. Já "aberta o tempo todo" de verdade não tem fronteira.
    expect(nextStatusChange(always, brt(10))).not.toBeNull();
  });
});
