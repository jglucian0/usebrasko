/**
 * Trava do keep-alive do banco: só deixa o Neon acordado durante o horário de operação, em produção.
 * Pura e sem I/O, para que a cota gratuita (100 CU-hours/mês) não dependa do agendador externo.
 * 17:00–00:59 = 8 h/dia ≈ 60 CU-hours/mês com o compute mínimo (0,25 CU).
 */

export type PingDecision = { allowed: boolean; reason: PingReason };
export type PingReason = "within_operating_hours" | "outside_operating_hours" | "non_production_environment";

const TIME_ZONE = "America/Sao_Paulo";
const OPENING_HOUR = 17;
/** Último minuto atendido: 00:59 (a hora 0 entra na janela; 01:00 já não). */
const CLOSING_HOUR_EXCLUSIVE = 1;

const hourFormatter = new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, hour: "numeric", hourCycle: "h23" });

export function isProduction(env: Readonly<Record<string, string | undefined>>): boolean {
  return env.VERCEL_ENV === "production" || env.NODE_ENV === "production";
}

function brasiliaHour(now: Date): number {
  return Number(hourFormatter.format(now));
}

function isWithinOperatingHours(hour: number): boolean {
  return hour >= OPENING_HOUR || hour < CLOSING_HOUR_EXCLUSIVE;
}

export function shouldPingDatabase(now: Date, env: Readonly<Record<string, string | undefined>>): PingDecision {
  if (!isProduction(env)) return { allowed: false, reason: "non_production_environment" };
  if (!isWithinOperatingHours(brasiliaHour(now))) return { allowed: false, reason: "outside_operating_hours" };
  return { allowed: true, reason: "within_operating_hours" };
}
