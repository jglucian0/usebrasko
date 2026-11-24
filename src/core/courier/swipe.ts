/** Fração do trilho que precisa ser percorrida para confirmar. */
export const SWIPE_THRESHOLD = 0.85;

/** Progresso do arrasto (0 a 1). Sem trilho medido (max <= 0) o progresso é 0. */
export function swipeProgress(offset: number, max: number): number {
  if (!(max > 0)) return 0;
  return Math.min(1, Math.max(0, offset / max));
}

/** O arrasto chegou longe o bastante para confirmar. */
export function isSwipeComplete(offset: number, max: number): boolean {
  return swipeProgress(offset, max) >= SWIPE_THRESHOLD;
}

/** Posição do polegar durante o arrasto, presa entre 0 e o fim do trilho. */
export function clampSwipeOffset(delta: number, max: number): number {
  return Math.min(Math.max(0, max), Math.max(0, delta));
}
