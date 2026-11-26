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

const STORE_TZ = "America/Sao_Paulo";

/** "sexta, 28/11, às 20:30" (horário de Brasília). */
export function reservationWhen(iso: string): string {
  const d = new Date(iso);
  const day = d.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit", timeZone: STORE_TZ });
  const time = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: STORE_TZ });
  return `${day} às ${time}`;
}

/** Texto livre do aviso de reserva (só é enviado dentro das 24 h da conversa, então nunca é template cobrado). */
export function reservationMessage(
  kind: "CONFIRMED" | "REMINDER",
  r: { name: string; guests: number; reservedForIso: string },
): string {
  const first = r.name.trim().split(/\s+/)[0] || "";
  const people = `${r.guests} ${r.guests === 1 ? "pessoa" : "pessoas"}`;
  const when = reservationWhen(r.reservedForIso);
  return kind === "CONFIRMED"
    ? `Oi, ${first}! Sua reserva está confirmada ✅ ${people}, ${when}. Se precisar mudar ou cancelar, é só avisar por aqui. Até lá!`
    : `Oi, ${first}! Passando para lembrar da sua reserva hoje: ${people}, ${when}. Te esperamos! Se não puder vir, avise por aqui para liberarmos a mesa.`;
}
