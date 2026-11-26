/** Reservas de mesa (regra pura). Cada reserva segura a mesa por uma janela; duas reservas não podem se sobrepor. */

/** Quanto tempo uma reserva ocupa a mesa (minutos). */
export const RESERVATION_DURATION_MIN = 120;
/** Reserva só até este tempo à frente (dias) e até este atraso (minutos) ao cadastrar. */
export const RESERVATION_MAX_DAYS_AHEAD = 60;
export const RESERVATION_MAX_PAST_MIN = 30;

export type ReservationWindow = { reservedFor: string };

/** A nova reserva bate com alguma já marcada na mesma mesa (janelas de `RESERVATION_DURATION_MIN` que se cruzam)? */
export function hasReservationConflict(existing: ReservationWindow[], candidateIso: string): boolean {
  const at = new Date(candidateIso).getTime();
  const span = RESERVATION_DURATION_MIN * 60_000;
  return existing.some((r) => Math.abs(new Date(r.reservedFor).getTime() - at) < span);
}

/** Valida o horário: data válida, não muito no passado e não distante demais. Devolve a mensagem de erro ou null. */
export function reservationTimeError(iso: string, now: number = Date.now()): string | null {
  const at = new Date(iso).getTime();
  if (!Number.isFinite(at)) return "Horário inválido.";
  if (at < now - RESERVATION_MAX_PAST_MIN * 60_000) return "Esse horário já passou.";
  if (at > now + RESERVATION_MAX_DAYS_AHEAD * 24 * 60 * 60_000) return `Reserve com até ${RESERVATION_MAX_DAYS_AHEAD} dias de antecedência.`;
  return null;
}
