/** Palavras que indicam bebida no nome do item (comparadas sem acento e em minúsculas). */
const DRINK_WORDS = [
  "bebida", "refri", "coca", "guarana", "fanta", "sprite", "pepsi", "suco", "agua", "h2oh", "cerveja", "chopp", "long neck", "heineken", "skol", "brahma",
  "budweiser", "stella", "energetico", "red bull", "monster", "cha gelado", "lata", "2l", "1l", "600ml", "350ml", "litro",
];

const normalize = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export type BagAlert = {
  hasDrink: boolean;
  hasObs: boolean;
  /** Texto do selo antes de abrir a sacola; null = nada crítico. */
  label: string | null;
};

/** Itens críticos na sacola (bebida que vaza/esquece, observação especial) para avisar antes de o entregador abrir a lista. */
export function detectBagAlerts(items: readonly { name: string; addons?: readonly string[] }[], obs: string | null): BagAlert {
  const hasDrink = items.some((item) => {
    const text = normalize([item.name, ...(item.addons ?? [])].join(" "));
    return DRINK_WORDS.some((word) => new RegExp(`(^|[^a-z0-9])${word}([^a-z0-9]|$)`).test(text) || (word.length > 4 && text.includes(word)));
  });
  const hasObs = Boolean(obs && obs.trim());
  const parts = [hasDrink ? "🥤 Contém bebida" : null, hasObs ? "📝 Tem observação" : null].filter(Boolean);
  return { hasDrink, hasObs, label: parts.length > 0 ? `${parts.join(" • ")} • Conferir` : null };
}
