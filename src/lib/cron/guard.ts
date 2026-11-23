import { getStoreStatus } from "@/core/store/opening-hours";
import { getCachedOperatingSchedule } from "@/lib/cache/store-cache";
import { getTenantRef } from "@/infra/tenant/resolve";

import { CRON_WINDOWS, isWithinBrtWindow } from "./business-hours";
import { isInOperatingWindow, isOpenWithMargin, WINDOW_PROFILES, type JobName } from "./operating-window";

/**
 * O job precisa do banco acordado agora? Segue o horário cadastrado pelo dono (lido de cache, sem consultar o
 * Neon). Se o horário não puder ser lido, usa a janela fixa de `CRON_WINDOWS` (nunca deixa o job parar de vez).
 */
export async function isJobWithinOperatingWindow(job: JobName, now: Date = new Date()): Promise<boolean> {
  try {
    const ref = await getTenantRef();
    if (ref) {
      const schedule = await getCachedOperatingSchedule(ref.id);
      if (schedule) return isInOperatingWindow(schedule, now, WINDOW_PROFILES[job]);
    }
  } catch {
    /* sem cache/banco agora: janela fixa */
  }
  return isWithinBrtWindow(now, CRON_WINDOWS[job]);
}

/**
 * A loja está aberta agora E ainda ficará aberta por `marginMin` minutos? Lê só o horário em cache (nunca o Neon).
 * null = não deu para saber: quem chama segue para a checagem normal.
 */
export async function isStoreOpenWithMargin(marginMin: number, now: Date = new Date()): Promise<boolean | null> {
  try {
    const ref = await getTenantRef();
    if (!ref) return null;
    const schedule = await getCachedOperatingSchedule(ref.id);
    if (!schedule) return null;
    return isOpenWithMargin(schedule, now, marginMin);
  } catch {
    return null;
  }
}

/**
 * A loja está aberta AGORA? Lê só o horário em cache (nunca o Neon). null = não deu para saber (sem cache/tenant):
 * quem chama NÃO deve bloquear por isso, só seguir para a checagem normal.
 */
export async function isStoreOpenNow(now: Date = new Date()): Promise<boolean | null> {
  try {
    const ref = await getTenantRef();
    if (!ref) return null;
    const schedule = await getCachedOperatingSchedule(ref.id);
    if (!schedule) return null;
    return getStoreStatus({ openingHours: schedule.openingHours, isOpenOverride: schedule.isOpenOverride, now }).isOpen;
  } catch {
    return null;
  }
}
