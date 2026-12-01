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

/** As 3 primeiras categorias com produtos: viram os atalhos do widget. */
export function quickCategories<T extends { id: string; name: string; products: unknown[] }>(categories: T[], max = 3): { id: string; name: string }[] {
  return categories.filter((c) => c.products.length > 0).slice(0, max).map((c) => ({ id: c.id, name: c.name }));
}
