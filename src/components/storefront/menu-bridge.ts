import type { CatalogCategory, CatalogProduct } from "@/core/schemas/product";

/**
 * Ponte entre o hero e o cardápio (componentes irmãos): o hero avisa por evento do navegador e o Menu reage.
 * Usada pelo widget de busca rápida do hero (busca e atalhos de categoria).
 */
export const MENU_SEARCH_EVENT = "store:menu-search";
export const MENU_CATEGORY_EVENT = "store:menu-category";

export function requestMenuSearch(query: string): void {
  window.dispatchEvent(new CustomEvent<string>(MENU_SEARCH_EVENT, { detail: query }));
}

export function requestMenuCategory(categoryId: string): void {
  window.dispatchEvent(new CustomEvent<string>(MENU_CATEGORY_EVENT, { detail: categoryId }));
}

export type QuickOrderItem = { product: CatalogProduct; categoryName: string };

/** Produto sugerido no pedido rápido do hero: o primeiro disponível com foto; sem foto, o primeiro disponível. */
export function pickQuickOrderItem(categories: CatalogCategory[]): QuickOrderItem | null {
  let firstAvailable: QuickOrderItem | null = null;
  for (const category of categories) {
    for (const product of category.products) {
      if (!product.isAvailable) continue;
      if (product.imageUrl) return { product, categoryName: category.name };
      firstAvailable ??= { product, categoryName: category.name };
    }
  }
  return firstAvailable;
}

const normalize = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Produtos que podem ser a sugestão do dia: disponíveis e de categorias cujo nome contém algum dos trechos
 * (ex.: ["cafe", "assad"] pega "Café" e "Assados"; sem acento/caixa). Prefere os com foto; sem nenhum com foto, usa todos.
 */
export function quickOrderCandidates(categories: CatalogCategory[], only: string[]): QuickOrderItem[] {
  const keys = only.map(normalize);
  const all: QuickOrderItem[] = [];
  for (const category of categories) {
    const name = normalize(category.name);
    if (!keys.some((k) => name.includes(k))) continue;
    for (const product of category.products) if (product.isAvailable) all.push({ product, categoryName: category.name });
  }
  const withImage = all.filter((i) => i.product.imageUrl);
  return withImage.length > 0 ? withImage : all;
}

/** Data de hoje em Brasília (AAAA-MM-DD): a "virada do dia" da sugestão. */
export function brasiliaDayKey(now: Date = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

/** Sugestão do dia: gira entre os candidatos, um por dia, sem repetir o de ontem (a não ser que só haja um). */
export function pickDailyItem(items: QuickOrderItem[], dayKey: string): QuickOrderItem | null {
  if (items.length === 0) return null;
  const [y, m, d] = dayKey.split("-").map(Number);
  const dayNumber = Math.floor(Date.UTC(y, (m || 1) - 1, d || 1) / 86_400_000);
  return items[((dayNumber % items.length) + items.length) % items.length];
}

/** As 3 primeiras categorias com produtos: viram os atalhos do widget. */
export function quickCategories<T extends { id: string; name: string; products: unknown[] }>(categories: T[], max = 3): { id: string; name: string }[] {
  return categories.filter((c) => c.products.length > 0).slice(0, max).map((c) => ({ id: c.id, name: c.name }));
}
