import type { CatalogProduct } from "../schemas/product";

/** Item salvo do carrinho (sem preço: o preço vem sempre do catálogo atual). */
export type SavedItem = {
  productId: string;
  name: string;
  quantity: number;
  addons: { addonId: string; quantity: number }[];
  note?: string | null;
};

export type RestoredLine = {
  productId: string;
  name: string;
  imageUrl: string | null;
  unitPriceCents: number;
  quantity: number;
  addons: { addonId: string; name: string; priceCents: number; quantity: number }[];
  note?: string;
};

export type RestoredCart = {
  lines: RestoredLine[];
  /** Nomes dos itens que não voltaram (saíram do cardápio, ficaram indisponíveis ou perderam um adicional obrigatório). */
  dropped: string[];
  /** Algum adicional indisponível foi tirado de um item que voltou. */
  adjusted: boolean;
};

/**
 * Reconstrói o carrinho EXATAMENTE como o cliente deixou, mas só com o que ainda existe e está disponível agora,
 * a preço atual. Nada é inventado: item indisponível sai e é avisado; adicional indisponível sai; item que ficaria
 * sem um adicional obrigatório sai inteiro (senão o pedido seria recusado no fim).
 */
export function restoreSavedCart(items: SavedItem[], catalog: CatalogProduct[]): RestoredCart {
  const byId = new Map(catalog.map((p) => [p.id, p]));
  const lines: RestoredLine[] = [];
  const dropped: string[] = [];
  let adjusted = false;

  for (const item of items) {
    const product = byId.get(item.productId);
    if (!product || !product.isAvailable) {
      dropped.push(item.name);
      continue;
    }
    const allAddons = new Map(
      product.addonGroups.flatMap((g) => g.addons.map((a) => [a.id, { addon: a, groupId: g.id }] as const)),
    );
    const kept: RestoredLine["addons"] = [];
    const perGroup = new Map<string, number>();
    for (const sel of item.addons) {
      const found = allAddons.get(sel.addonId);
      if (!found || !found.addon.isAvailable) {
        adjusted = true;
        continue;
      }
      const quantity = Math.min(sel.quantity, found.addon.maxQuantity);
      kept.push({ addonId: found.addon.id, name: found.addon.name, priceCents: found.addon.priceCents, quantity });
      perGroup.set(found.groupId, (perGroup.get(found.groupId) ?? 0) + quantity);
    }
    const missingRequired = product.addonGroups.some((g) => g.minSelections > 0 && (perGroup.get(g.id) ?? 0) < g.minSelections);
    if (missingRequired) {
      dropped.push(item.name);
      continue;
    }
    lines.push({
      productId: product.id,
      name: product.name,
      imageUrl: product.imageUrl,
      unitPriceCents: product.priceCents,
      quantity: item.quantity,
      addons: kept,
      ...(item.note ? { note: item.note } : {}),
    });
  }
  return { lines, dropped, adjusted };
}

/**
 * Texto do carrinho para a variável do template ("Vi que você deixou {{3}} pronto no carrinho"): até 3 itens
 * pelo nome e o resto como "mais N". Sem quebra de linha, tabulação nem espaços em sequência (a Meta recusa).
 */
export function describeCartForTemplate(lines: { name: string; quantity: number }[]): string {
  const clean = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, 40);
  const labels = lines.map((l) => (l.quantity > 1 ? `${l.quantity}x ${clean(l.name)}` : clean(l.name)));
  if (labels.length === 0) return "seu pedido";
  if (labels.length === 1) return labels[0];
  if (labels.length <= 3) return `${labels.slice(0, -1).join(", ")} e ${labels[labels.length - 1]}`;
  const rest = labels.length - 2;
  return `${labels[0]}, ${labels[1]} e mais ${rest} ${rest === 1 ? "item" : "itens"}`;
}
