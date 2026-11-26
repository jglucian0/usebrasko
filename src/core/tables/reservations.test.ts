import { describe, expect, it } from "vitest";

import { hasReservationConflict, reservationTimeError } from "./reservations";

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
