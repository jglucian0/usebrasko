/** Posição (fixed) do balão do ⓘ: abaixo do ícone, centralizado, sempre dentro da tela; sem espaço embaixo, vai para cima. */
export function tipPosition(
  anchor: { left: number; top: number; width: number; height: number },
  viewport: { width: number; height: number },
  tip: { width: number; height: number },
  gap = 8,
  margin = 8,
): { left: number; top: number; placement: "below" | "above" } {
  const maxWidth = Math.max(0, viewport.width - margin * 2);
  const width = Math.min(tip.width, maxWidth);
  const center = anchor.left + anchor.width / 2;
  const left = Math.min(Math.max(center - width / 2, margin), Math.max(margin, viewport.width - width - margin));
  const below = anchor.top + anchor.height + gap;
  const fitsBelow = below + tip.height + margin <= viewport.height;
  const above = anchor.top - gap - tip.height;
  if (fitsBelow || above < margin) return { left, top: below, placement: "below" };
  return { left, top: above, placement: "above" };
}
