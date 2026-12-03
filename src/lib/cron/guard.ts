import { getStoreStatus } from "@/core/store/opening-hours";
import { getCachedAllOperatingSchedules, getCachedOperatingSchedule } from "@/lib/cache/store-cache";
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
    } else {
      /* Endereço sem loja (painel único, agente de impressão apontado para o app.): vale o expediente de QUALQUER loja,
         nunca o horário fixo de uma loja só. */
      const all = await getCachedAllOperatingSchedules();
      if (all && all.length > 0) return all.some((schedule) => isInOperatingWindow(schedule, now, WINDOW_PROFILES[job]));
    }
  } catch {
    /* sem cache/banco agora: janela fixa */
  }
  return isWithinBrtWindow(now, CRON_WINDOWS[job]);
}

/** O job de UMA loja (cron que percorre as lojas): horário dela em cache; sem ele, a janela fixa. */
export async function isStoreWithinOperatingWindow(tenantId: string, job: JobName, now: Date = new Date()): Promise<boolean> {
  try {
    const schedule = await getCachedOperatingSchedule(tenantId);
    if (schedule) return isInOperatingWindow(schedule, now, WINDOW_PROFILES[job]);
  } catch {
    /* sem cache/banco agora: janela fixa */
  }
  return isWithinBrtWindow(now, CRON_WINDOWS[job]);
}

/**
 * ALGUMA loja da plataforma precisa do banco acordado agora? É o critério do keep-alive do Neon: fica acordado enquanto
 * qualquer loja funciona (cada uma no seu horário) e dorme quando nenhuma funciona. Lê só do cache. Se o horário das
 * lojas não puder ser lido (ou não houver nenhuma), cai na regra de uma loja só (`isJobWithinOperatingWindow`).
 */
export async function isAnyStoreWithinOperatingWindow(job: JobName, now: Date = new Date()): Promise<boolean> {
  try {
    const schedules = await getCachedAllOperatingSchedules();
    if (schedules.length > 0) return schedules.some((schedule) => isInOperatingWindow(schedule, now, WINDOW_PROFILES[job]));
  } catch {
    /* sem cache/banco agora: regra de uma loja só (que tem a janela fixa de segurança) */
  }
  return isJobWithinOperatingWindow(job, now);
}

/**
 * A loja está aberta agora E ainda ficará aberta por `marginMin` minutos? Lê só o horário em cache (nunca o Neon).
 * null = não deu para saber: quem chama segue para a checagem normal.
 */
export async function isStoreOpenWithMargin(marginMin: number, now: Date = new Date(), tenantId?: string): Promise<boolean | null> {
  try {
    const id = tenantId ?? (await getTenantRef())?.id;
    if (!id) return null;
    const schedule = await getCachedOperatingSchedule(id);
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
export async function isStoreOpenNow(now: Date = new Date(), tenantId?: string): Promise<boolean | null> {
  try {
    const id = tenantId ?? (await getTenantRef())?.id;
    if (!id) return null;
    const schedule = await getCachedOperatingSchedule(id);
    if (!schedule) return null;
    return getStoreStatus({ openingHours: schedule.openingHours, isOpenOverride: schedule.isOpenOverride, now }).isOpen;
  } catch {
    return null;
  }
}
