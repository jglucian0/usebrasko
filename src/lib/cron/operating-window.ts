import { getStoreStatus, type OpeningHours } from "@/core/store/opening-hours";

/**
 * Janela em que um job precisa do banco acordado, derivada do horário REAL da loja (dia da semana, virada da
 * madrugada, loja aberta à força). Pura: o horário vem de um cache (ver `getCachedOperatingSchedule`), nunca do Neon.
 */

export type OperatingSchedule = { openingHours: OpeningHours; isOpenOverride: boolean | null };

/** Folga (min) antes de abrir e depois de fechar em que o job ainda roda. */
export type WindowProfile = { beforeMin: number; afterMin: number };

export const WINDOW_PROFILES = {
  /** Keep-alive: acorda o Neon pouco antes de abrir (evita cold start no 1º pedido) e para ao fechar. */
  health: { beforeMin: 15, afterMin: 0 },
  /** Reenvio ao Saipos: segue 1 h depois de fechar (pedido que entrou nos últimos minutos). */
  saiposRetry: { beforeMin: 0, afterMin: 60 },
  /** Agente de impressão da loja: consulta a fila só no expediente (+1 h, pedido que entrou nos últimos minutos). */
  printAgent: { beforeMin: 0, afterMin: 60 },
  /** Retornos/campanhas/notas: até 1h30 depois de fechar (a nota é pedida ~40 min após a entrega). */
  whatsappFollowups: { beforeMin: 0, afterMin: 90 },
  /** Funil do cardápio: só vale a pena registrar visitas de quem está perto do expediente. */
  track: { beforeMin: 60, afterMin: 30 },
  /** Acompanhamento do pedido pelo cliente: segue 2 h depois de fechar (a entrega do último pedido ainda está rolando). */
  orderTracking: { beforeMin: 0, afterMin: 120 },
} as const satisfies Record<string, WindowProfile>;

export type JobName = keyof typeof WINDOW_PROFILES;

const MIN = 60_000;

/**
 * Loja aberta AGORA e ainda aberta daqui a `marginMin` minutos (sobra tempo para o cliente ler e pedir antes de fechar).
 * Aberta à força vale sem limite; fechada à força vale como fechada. Pura: o horário vem do cache.
 */
export function isOpenWithMargin(schedule: OperatingSchedule, now: Date, marginMin: number): boolean {
  const openNow = getStoreStatus({ openingHours: schedule.openingHours, isOpenOverride: schedule.isOpenOverride, now }).isOpen;
  if (!openNow) return false;
  if (schedule.isOpenOverride === true) return true;
  return getStoreStatus({ openingHours: schedule.openingHours, isOpenOverride: null, now: new Date(now.getTime() + marginMin * MIN) }).isOpen;
}

export function isInOperatingWindow(schedule: OperatingSchedule, now: Date, profile: WindowProfile): boolean {
  // Aberta à força (ex.: dono abriu numa terça): tudo liga. Fechada à força não encurta: segue o horário cadastrado.
  if (schedule.isOpenOverride === true) return true;
  const openAt = (t: number) =>
    getStoreStatus({ openingHours: schedule.openingHours, isOpenOverride: null, now: new Date(t) }).isOpen;
  const t = now.getTime();
  return openAt(t) || openAt(t + profile.beforeMin * MIN) || openAt(t - profile.afterMin * MIN);
}
