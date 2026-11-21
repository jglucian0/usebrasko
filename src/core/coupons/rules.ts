/** Restrições de dia e horário de um cupom (horário de Brasília). */
export type CouponSchedule = {
  /** 0 = domingo … 6 = sábado; null/vazio = todos os dias. */
  weekdays: number[] | null;
  /** Minutos desde 00:00; ambos nulos = o dia todo. Se início > fim, a janela atravessa a meia-noite. */
  fromMinute: number | null;
  toMinute: number | null;
};

export const WEEKDAY_LABELS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"] as const;

const TIME_ZONE = "America/Sao_Paulo";

function brazilClock(now: Date): { weekday: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  return { weekday, minute: Number(get("hour")) * 60 + Number(get("minute")) };
}

export function formatMinute(minute: number): string {
  const h = Math.floor(minute / 60);
  const m = minute % 60;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, "0")}`;
}

/** "seg, qua e sex" / "todos os dias". */
export function formatWeekdays(weekdays: number[] | null): string {
  if (!weekdays || weekdays.length === 0 || weekdays.length === 7) return "todos os dias";
  const names = [...new Set(weekdays)].sort((a, b) => a - b).map((d) => WEEKDAY_LABELS[d]);
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`;
}

/** null = pode usar agora; senão, a mensagem para o cliente. */
export function couponScheduleError(schedule: CouponSchedule, now: Date = new Date()): string | null {
  const { weekday, minute } = brazilClock(now);

  const hasWindow = schedule.fromMinute != null && schedule.toMinute != null;
  const inWindow = (from: number, to: number, at: number) => (from <= to ? at >= from && at < to : at >= from || at < to);

  if (schedule.weekdays && schedule.weekdays.length > 0 && schedule.weekdays.length < 7) {
    // Janela que atravessa a meia-noite: a madrugada ainda pertence ao dia anterior.
    const effectiveDay =
      hasWindow && schedule.fromMinute! > schedule.toMinute! && minute < schedule.toMinute! ? (weekday + 6) % 7 : weekday;
    if (!schedule.weekdays.includes(effectiveDay)) {
      return `Este cupom vale só ${formatWeekdays(schedule.weekdays)}.`;
    }
  }
  if (hasWindow && !inWindow(schedule.fromMinute!, schedule.toMinute!, minute)) {
    return `Este cupom vale só das ${formatMinute(schedule.fromMinute!)} às ${formatMinute(schedule.toMinute!)}.`;
  }
  return null;
}
