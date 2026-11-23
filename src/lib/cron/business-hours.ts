/**
 * Janelas FIXAS (horário de Brasília, UTC-3), usadas só como plano B quando o horário cadastrado pela loja não pode
 * ser lido (ver `guard.ts`). O normal é a janela seguir o horário do dono (`operating-window.ts`).
 */

export type BrtWindow = { startHour: number; endHourExclusive: number };

export const CRON_WINDOWS = {
  /** 17:00–00:59 BRT. */
  health: { startHour: 17, endHourExclusive: 1 },
  /** 17:00–01:59 BRT. */
  saiposRetry: { startHour: 17, endHourExclusive: 2 },
  /** 17:00–01:59 BRT (agente de impressão da loja; só vale se o horário cadastrado não puder ser lido). */
  printAgent: { startHour: 17, endHourExclusive: 2 },
  /** 10:00–21:59 BRT. */
  whatsappFollowups: { startHour: 10, endHourExclusive: 22 },
  /** 16:00–01:59 BRT. */
  track: { startHour: 16, endHourExclusive: 2 },
  /** 17:00–02:59 BRT. */
  orderTracking: { startHour: 17, endHourExclusive: 3 },
} as const satisfies Record<string, BrtWindow>;

const hourFormatter = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", hour: "numeric", hourCycle: "h23" });

/** A janela pode atravessar a meia-noite (start > end). */
export function isWithinBrtWindow(now: Date, { startHour, endHourExclusive }: BrtWindow): boolean {
  const hour = Number(hourFormatter.format(now));
  return startHour < endHourExclusive
    ? hour >= startHour && hour < endHourExclusive
    : hour >= startHour || hour < endHourExclusive;
}

/** Resposta padrão de "fora do expediente" (200, para o agendador não tratar como falha). */
export const OUTSIDE_HOURS_BODY = { skipped: true, reason: "outside_hours" } as const;
