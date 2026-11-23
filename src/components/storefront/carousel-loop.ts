/** Quantas cópias da lista o carrossel infinito renderiza (a do meio é a "real"; as outras são clones). */
export const LOOP_COPIES = 3;

/** Com menos itens que isso o carrossel não faz loop (repetir 1 ou 2 cards fica estranho). */
export const MIN_LOOP_ITEMS = 3;

export function canLoop(itemCount: number): boolean {
  return itemCount >= MIN_LOOP_ITEMS;
}

/**
 * Se o card mais próximo (índice na lista com clones) saiu da cópia do meio, quantos "conjuntos" é preciso
 * deslocar o scroll para voltar a ela: -1 (estava na cópia da frente), +1 (estava na de trás) ou 0.
 * O deslocamento é exatamente a largura de um conjunto, então a tela não muda visualmente.
 */
export function loopShift(nearestIndex: number, itemCount: number): -1 | 0 | 1 {
  if (itemCount <= 0) return 0;
  if (nearestIndex >= itemCount * 2) return -1;
  if (nearestIndex < itemCount) return 1;
  return 0;
}

/** Índice do card de destino ao clicar numa seta: sempre ±1 a partir do card base, limitado à lista. */
export function stepIndex(base: number, direction: 1 | -1, total: number): number {
  return Math.min(Math.max(base + direction, 0), Math.max(0, total - 1));
}
