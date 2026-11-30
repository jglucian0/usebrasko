import type { CatalogCategory } from "@/core/schemas/product";

/**
 * O que o cliente final enxerga no cardápio: só categorias ativas (e com itens), na ordem do cardápio. Produto
 * pausado continua na lista, marcado como "Esgotado", exatamente como na loja. Puro.
 */
export function buildPreviewMenu(categories: readonly (CatalogCategory & { isActive: boolean })[]): CatalogCategory[] {
  return [...categories]
    .filter((category) => category.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "pt-BR"))
    .map(({ id, name, sortOrder, products }) => ({
      id,
      name,
      sortOrder,
      products: [...products].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "pt-BR")),
    }))
    .filter((category) => category.products.length > 0);
}

/** Troca a ordem de uma categoria com a vizinha; devolve null se não há para onde ir. */
export function moveCategory<T extends { id: string }>(items: readonly T[], id: string, direction: -1 | 1): T[] | null {
  const from = items.findIndex((item) => item.id === id);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= items.length) return null;
  const next = [...items];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

export type PreviewTab = { id: "menu" | "orders" | "loyalty"; label: string };

/**
 * Abas da barra inferior do celular simulado: Cardápio, Pedidos e, só com o módulo de marketing ligado, o programa
 * de fidelidade com o nome que a plataforma definiu para a loja.
 */
export function previewTabs(input: { marketing: boolean; loyaltyName?: string | null }): PreviewTab[] {
  const tabs: PreviewTab[] = [
    { id: "menu", label: "Cardápio" },
    { id: "orders", label: "Pedidos" },
  ];
  if (input.marketing) tabs.push({ id: "loyalty", label: input.loyaltyName?.trim() || "Fidelidade" });
  return tabs;
}
