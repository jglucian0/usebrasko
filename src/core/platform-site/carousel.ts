/** Posição de cada cartão em um carrossel circular. Regra pura. */

/** Distância, em cartões, do item `index` até o ativo, pelo caminho mais curto: negativo fica à esquerda. */
export function circularOffset(index: number, active: number, total: number): number {
  const half = Math.floor(total / 2);
  return ((((index - active + half) % total) + total) % total) - half;
}

/**
 * Quantas vezes repetir a lista para o cartão que dá a volta trocar de lado FORA da tela. Com poucos itens não repete,
 * para o mesmo vídeo não aparecer lado a lado.
 */
export function loopCopies(total: number, minSlides = 11, minToRepeat = 5): number {
  return total >= minToRepeat ? Math.max(1, Math.ceil(minSlides / total)) : 1;
}

/** Quantos cartões andar ao soltar um arrasto de `drag` px (positivo = para a direita) com cartões a cada `step` px. */
export function dragSteps(drag: number, step: number, threshold = 40): number {
  if (Math.abs(drag) < threshold || step <= 0) return 0;
  return -Math.sign(drag) * Math.max(1, Math.round(Math.abs(drag) / step));
}

/** Índice depois de andar `step` cartões, dando a volta. */
export function wrapIndex(active: number, step: number, total: number): number {
  return (((active + step) % total) + total) % total;
}
