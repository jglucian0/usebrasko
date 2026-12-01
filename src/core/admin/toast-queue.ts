/**
 * Fila dos avisos flutuantes do painel. Regra pura: decide quais avisos ficam visíveis e quais são descartados, para os
 * avisos nunca se sobreporem nem se repetirem (tela e ação disparando o mesmo "salvou" ao mesmo tempo).
 */
export type ToastKind = "success" | "error";
export type ToastItem = { id: number; kind: ToastKind; message: string; at: number };

/** Texto genérico que as ações mostram quando a tela não tem uma mensagem mais específica. */
export const GENERIC_SAVED = "Alteração salva.";
/** Quantos avisos aparecem empilhados ao mesmo tempo (os mais antigos saem primeiro). */
export const MAX_VISIBLE = 3;
/** Janela em que o aviso genérico é considerado duplicata de um aviso mais específico. */
export const DEDUPE_MS = 1500;
/** Quanto tempo cada aviso fica na tela. */
export const TOAST_DURATION_MS = 4000;

export function enqueueToast(queue: ToastItem[], incoming: { kind: ToastKind; message: string }, now: number, id: number): ToastItem[] {
  const isGeneric = incoming.kind === "success" && incoming.message === GENERIC_SAVED;

  // O genérico não aparece se acabou de aparecer outro aviso de sucesso (mais específico) dessa mesma ação.
  if (isGeneric && queue.some((t) => t.kind === "success" && now - t.at < DEDUPE_MS)) return queue;

  // Um aviso específico substitui o genérico que acabou de chegar da mesma ação.
  let next = isGeneric ? queue : queue.filter((t) => !(t.kind === "success" && t.message === GENERIC_SAVED && now - t.at < DEDUPE_MS));

  // Mesmo texto repetido: renova em vez de empilhar duas cópias.
  next = next.filter((t) => !(t.kind === incoming.kind && t.message === incoming.message));

  return [...next, { id, kind: incoming.kind, message: incoming.message, at: now }].slice(-MAX_VISIBLE);
}

export function dismissToast(queue: ToastItem[], id: number): ToastItem[] {
  return queue.filter((t) => t.id !== id);
}
