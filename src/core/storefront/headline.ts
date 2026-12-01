/**
 * Título do hero escrito como texto simples: `*palavra*` vira destaque (cor de realce) e quebra de linha vira nova linha.
 * Ex.: "O *MUNDO* EM\nCADA *MORDIDA*". Regra PURA.
 */
export type HeadlineSegment = { text: string; highlight: boolean };

export function parseHeadline(source: string): HeadlineSegment[][] {
  return source
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => {
      const segments: HeadlineSegment[] = [];
      /* Pares de * delimitam o destaque; um * sobrando fica como texto comum. */
      const parts = line.split("*");
      const pairs = parts.length % 2 === 1 ? parts.length : parts.length - 1;
      parts.forEach((part, i) => {
        const inside = i % 2 === 1 && i < pairs;
        const text = i >= pairs && i > 0 && parts.length % 2 === 0 ? `*${part}` : part;
        if (!text) return;
        const last = segments[segments.length - 1];
        if (last && last.highlight === inside) last.text += text;
        else segments.push({ text, highlight: inside });
      });
      return segments;
    });
}
