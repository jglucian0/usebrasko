import type { CatalogCategory, CatalogProduct } from "@/core/schemas/product";

const MAX_FEATURED = 10;

/**
 * Produtos do carrossel "Destaques da Casa": os marcados como destaque no painel e disponíveis, na ordem do
 * cardápio (categoria, depois posição). Usa só os dados já carregados do cardápio; o produto continua também
 * na categoria original.
 */
export function pickFeatured(categories: CatalogCategory[], limit = MAX_FEATURED): CatalogProduct[] {
  const seen = new Set<string>();
  const picked: CatalogProduct[] = [];
  for (const category of categories) {
    for (const product of category.products) {
      if (!product.isFeatured || !product.isAvailable || seen.has(product.id)) continue;
      seen.add(product.id);
      picked.push(product);
    }
  }
  return picked.slice(0, limit);
}
