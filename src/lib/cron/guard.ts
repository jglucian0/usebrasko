import { getCachedOperatingSchedule } from "@/lib/cache/store-cache";
import { getTenantRef } from "@/infra/tenant/resolve";

import { CRON_WINDOWS, isWithinBrtWindow } from "./business-hours";
import { isInOperatingWindow, WINDOW_PROFILES, type JobName } from "./operating-window";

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
