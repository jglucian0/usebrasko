import type { CatalogCategory, CatalogProduct } from "@/core/schemas/product";

const MAX_FEATURED = 10;

/**
 * Produtos da seção "Mais pedidos": os marcados como destaque no painel e disponíveis, na ordem do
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

export type FeaturedLayout = "hidden" | "static-3" | "static-4" | "carousel";

/**
 * Como a seção "Mais pedidos" aparece conforme a quantidade de itens: até 2, nada (pouco para ser "destaque");
 * 3 ou 4, cards lado a lado e fixos; 5 ou mais, carrossel (não infinito).
 */
export function featuredLayout(count: number): FeaturedLayout {
  if (count <= 2) return "hidden";
  if (count === 3) return "static-3";
  if (count === 4) return "static-4";
  return "carousel";
}

/** Índice do card de destino ao clicar numa seta: sempre ±1 a partir do card base, limitado à lista. */
export function stepIndex(base: number, direction: 1 | -1, total: number): number {
  return Math.min(Math.max(base + direction, 0), Math.max(0, total - 1));
}
