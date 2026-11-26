/**
 * Estado de uma mesa, DERIVADO do que existe no banco (nunca gravado):
 *  - OCCUPIED: há uma conta (sessão) aberta;
 *  - NEEDS_CLEANING: a conta foi fechada e ninguém liberou a mesa ainda;
 *  - RESERVED: há reserva próxima (fase 3; já entra na regra para a grade não mudar depois);
 *  - FREE: nada disso.
 * Prioridade: ocupada > a limpar > reservada > livre.
 */
export type TableState = "FREE" | "OCCUPIED" | "NEEDS_CLEANING" | "RESERVED";

export type TableStateInput = {
  /** Há sessão OPEN para a mesa. */
  hasOpenSession: boolean;
  needsCleaning: boolean;
  /** Início (ISO) da próxima reserva ainda não atendida, se houver. */
  nextReservationAt?: string | null;
};

/** Quanto antes da hora marcada a mesa já aparece como reservada. */
export const RESERVATION_LEAD_MS = 60 * 60_000;
/** Quanto depois da hora marcada a reserva ainda segura a mesa (tolerância de atraso). */
export const RESERVATION_GRACE_MS = 30 * 60_000;

export function deriveTableState(input: TableStateInput, now: number = Date.now()): TableState {
  if (input.hasOpenSession) return "OCCUPIED";
  if (input.needsCleaning) return "NEEDS_CLEANING";
  if (input.nextReservationAt) {
    const at = new Date(input.nextReservationAt).getTime();
    if (Number.isFinite(at) && now >= at - RESERVATION_LEAD_MS && now <= at + RESERVATION_GRACE_MS) {
      return "RESERVED";
    }
  }
  return "FREE";
}

export const TABLE_STATE_LABELS: Record<TableState, string> = {
  FREE: "Livre",
  OCCUPIED: "Ocupada",
  NEEDS_CLEANING: "Limpar",
  RESERVED: "Reservada",
};

/** Minutos que a mesa está ocupada (0 se não há conta aberta ou a data é inválida). */
export function occupiedMinutes(openedAt: string | null | undefined, now: number = Date.now()): number {
  if (!openedAt) return 0;
  const start = new Date(openedAt).getTime();
  if (!Number.isFinite(start)) return 0;
  return Math.max(0, Math.floor((now - start) / 60_000));
}

/** A mesa está há mais tempo que o limite configurado? */
export function isOverTime(openedAt: string | null | undefined, limitMinutes: number, now: number = Date.now()): boolean {
  return occupiedMinutes(openedAt, now) >= limitMinutes;
}

/** "1h 25min", "40min", "agora" (menos de 1 min). */
export function formatDuration(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes < 1) return "agora";
  const h = Math.floor(minutes / 60);
  const m = Math.floor(minutes % 60);
  if (h === 0) return `${m}min`;
  return m === 0 ? `${h}h` : `${h}h ${m}min`;
}
