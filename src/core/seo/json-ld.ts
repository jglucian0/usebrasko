/** Serializa JSON-LD para dentro de <script>: "<" vira <, então texto do cardápio nunca fecha a tag. */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
