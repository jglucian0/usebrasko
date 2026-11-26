import { describe, expect, it } from "vitest";

import { hasReservationConflict, reservationMessage, reservationTimeError } from "./reservations";

const NOW = new Date("2026-11-26T18:00:00Z").getTime();
const at = (min: number) => new Date(NOW + min * 60_000).toISOString();

describe("reservas", () => {
  it("duas reservas a menos de 2 h na mesma mesa conflitam; a partir de 2 h não", () => {
    expect(hasReservationConflict([{ reservedFor: at(60) }], at(150))).toBe(true);
    expect(hasReservationConflict([{ reservedFor: at(60) }], at(180))).toBe(false);
    expect(hasReservationConflict([], at(60))).toBe(false);
  });
  it("horário no passado, distante demais ou inválido é recusado", () => {
    expect(reservationTimeError(at(-10), NOW)).toBeNull();
    expect(reservationTimeError(at(-60), NOW)).toBe("Esse horário já passou.");
    expect(reservationTimeError(at(60 * 24 * 90), NOW)).toContain("60 dias");
    expect(reservationTimeError("lixo", NOW)).toBe("Horário inválido.");
    expect(reservationTimeError(at(120), NOW)).toBeNull();
  });
});

describe("aviso da reserva", () => {
  const r = { name: "Maria da Silva", guests: 4, reservedForIso: "2026-11-27T23:30:00Z" }; // 20:30 em Brasília
  it("confirmação e lembrete usam o primeiro nome, as pessoas e o horário de Brasília", () => {
    const c = reservationMessage("CONFIRMED", r);
    expect(c).toContain("Maria!");
    expect(c).toContain("4 pessoas");
    expect(c).toContain("20:30");
    expect(c).toContain("confirmada");
    expect(reservationMessage("REMINDER", { ...r, guests: 1 })).toContain("1 pessoa,");
  });
});
