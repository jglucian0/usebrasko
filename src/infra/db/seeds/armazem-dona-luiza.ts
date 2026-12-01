/**
 * Cardápio inicial do "Armazém Dona Luiza" (carga ÚNICA, feita por `scripts/seed-armazem-dona-luiza.ts`). Sem fotos:
 * `imageUrl` fica nulo, para o dono enviar as imagens depois em /admin/cardapio. Dados + planejamento puros (sem banco),
 * para a carga ser idempotente e testável. Preços em centavos.
 */
export type SeedItem = { name: string; priceCents: number };
export type SeedCategory = { name: string; items: SeedItem[] };

const item = (name: string, priceCents: number): SeedItem => ({ name, priceCents });

export const STORE_ADDRESS = "Rua 7 de Setembro, 957 - Centro, Manoel Ribas/PR";
export const STORE_MIN_ORDER_CENTS = 1000;

export const ARMAZEM_MENU: SeedCategory[] = [
  {
    name: "Kombuchas",
    items: [
      item("Kombucha Maracujá e Hibisco 400ml Pod", 1699),
      item("Kombucha Morango e Hibisco 400ml Pod", 1699),
      item("Kombucha Sabor Abacaxi c/ Hortelã 310ml Pod", 1399),
      item("Kombucha Sabor Frutas Vermelhas Lata 310ml Pod", 1399),
      item("Kombucha Sabor Tangerina Lata 310ml Pod Kombucha", 1399),
      item("Kombucha Sabor Uva Lata 310ml Pod", 1399),
      item("Kombucha Uva 400ml Pod", 1699),
    ],
  },
  {
    name: "Lanches",
    items: [
      item("Baguete Frango Cremoso", 1400),
      item("Baguete Queijo", 1190),
      item("Bauru", 990),
      item("Choripan", 1800),
      item("Crepioca Frango com Requeijão", 1090),
      item("Crepioca Queijo", 790),
      item("Croissant Recheado com Peito de Peru", 1200),
      item("Misto Quente", 790),
      item("Omelete", 590),
      item("Omelete Recheado", 790),
      item("Ovos Cremosos com Bacon", 990),
      item("Pão com Nutella", 790),
      item("Pão com Ovos Mexidos", 600),
      item("Pão com Requeijão", 500),
      item("Pão na Chapa", 400),
      item("Sanduíche Natural de Frango", 800),
      item("Sanduíche Natural de Peito de Peru", 1100),
      item("Sanduíche Natural de Presunto e Mussarela", 800),
      item("Tapioca Banana com Canela", 800),
      item("Tapioca com Presunto de Queijo", 600),
      item("Tapioca com Queijo", 700),
      item("Tapioca Frango com Requeijão", 800),
      item("Tapioca Morango com Nutella", 1200),
      item("Waffle Doce de Leite", 890),
      item("Waffle Nutella com Morango", 1599),
      item("Wrap Carne e Queijo", 1450),
      item("Wrap Frango com Requeijão", 1300),
      item("X-Burguer", 1990),
      item("X-Salada", 2190),
    ],
  },
  {
    name: "Bebidas",
    items: [
      item("Coca Cola 1L", 1000),
      item("Coca Cola 2L", 1600),
      item("Coca Cola 600ml", 800),
      item("Coca Cola KS 290ml", 600),
      item("Coca Cola Lata 350ml", 600),
      item("Coca Cola Lata Zero 350ml", 600),
      item("Coca Cola Pet 200ml", 350),
      item("Del Valle Lata", 700),
      item("Fanta Lata Guaraná 350ml", 600),
      item("Fanta Lata Laranja 350ml", 550),
      item("Fanta Lata Uva 350ml", 600),
      item("Monster Lata", 1190),
      item("Red Bull Lata", 1100),
      item("Sprite Lata 350ml", 600),
      item("Água com Gás 500ml", 350),
      item("Água sem Gás 500ml", 300),
    ],
  },
  {
    name: "Assados",
    items: [
      item("Carolina Doce de Leite", 300),
      item("Croissant de Presunto e Queijo", 800),
      item("Croissant Recheio de Calabresa", 800),
      item("Donut Ring Recheio de Chocolate Branco", 690),
      item("Donut Ring Recheio Sabor Chocolate ao Leite", 690),
      item("Empada de Frango", 800),
      item("Pastel Folhada de Frango com Requeijão", 1000),
      item("Pastel Folhado de Chocolate", 1000),
      item("Pastel Folhado de Presunto e Queijo", 1000),
      item("Pastel Nata de Carne", 1200),
      item("Pastel Nata de Frango", 1200),
      item("Pão de Queijo 100g", 500),
      item("Pão de Queijo com Nutella", 800),
      item("Pão de Queijo com Presunto e Queijo", 700),
      item("Pão de Queijo Tradicional 40g", 250),
    ],
  },
  {
    name: "Sucos",
    items: [
      item("Suco Abacaxi com Hortelã", 800),
      item("Suco Acerola com Laranja", 800),
      item("Suco de Abacaxi", 800),
      item("Suco de Limão", 800),
      item("Suco de Mamão", 800),
      item("Suco de Manga", 800),
      item("Suco de Maracujá", 800),
      item("Suco de Morango", 800),
      item("Suco de Pêssego", 800),
      item("Suco de Uva", 800),
      item("Suco Verde", 800),
    ],
  },
  {
    name: "Doces",
    items: [
      item("Bolo do Dia", 590),
      item("Cookie 50g", 1200),
      item("Cookie Nutella", 1500),
      item("Kit 4 Doces sem Lactose e sem Açúcar", 1350),
      item("Torta Cheesecake", 1690),
      item("Torta de Iorguete Grego Proteico", 1490),
      item("Torta de Ovomaltine", 1490),
      item("Torta de Uva", 1290),
    ],
  },
  {
    name: "Café",
    items: [
      item("Café Gelado", 1500),
      item("Café Mocha", 1550),
      item("Cappuccino Armazém", 1500),
      item("Cappuccino Aromatizado", 1390),
      item("Cappuccino Gelado", 1600),
      item("Cappuccino Italiano", 800),
      item("Chocolate Quente", 1000),
      item("Expresso Americano", 550),
      item("Expresso Italiano", 500),
      item("Expresso Italiano Duplo", 850),
      item("Frappuccino", 1700),
      item("Macchiato", 1350),
    ],
  },
  {
    name: "Bebidas Geladas",
    items: [item("Pink Lemonade", 1400), item("Refreshers", 1400), item("Soda Italiana", 800), item("Strawberry Protein", 1800)],
  },
  {
    name: "Chás Quente",
    items: [item("Chá Cítrico", 350), item("Chá de Camomila", 300), item("Chá de Frutas Vermelhas", 300)],
  },
];

/** Minúsculas, sem acento, espaços colapsados: "Pão  de Queijo" e "pao de queijo" são o mesmo nome. */
export function normalizeName(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export type ExistingCategory = { id: string; name: string; sortOrder: number };
export type ExistingProduct = { categoryId: string; name: string; sortOrder: number };

export type PlannedCategory = {
  name: string;
  /** Categoria que já existe (nome normalizado igual): reaproveitada, nunca duplicada. */
  existingId: string | null;
  /** Só vale para categoria nova. */
  sortOrder: number;
  products: Array<{ name: string; priceCents: number; sortOrder: number }>;
  skippedProducts: string[];
};

export type SeedPlan = {
  categories: PlannedCategory[];
  newCategoryCount: number;
  existingCategoryCount: number;
  newProductCount: number;
  skippedProductCount: number;
};

/**
 * O que gravar, dado o que a loja JÁ tem. Categoria existente (por nome normalizado) é reaproveitada; produto cujo nome
 * normalizado já existe na loja é pulado. Reexecutar depois de uma carga completa não cria nada.
 */
export function planSeed(existingCategories: ExistingCategory[], existingProducts: ExistingProduct[], menu: SeedCategory[] = ARMAZEM_MENU): SeedPlan {
  const categoryByName = new Map(existingCategories.map((c) => [normalizeName(c.name), c]));
  const productNames = new Set(existingProducts.map((p) => normalizeName(p.name)));
  let nextCategoryOrder = existingCategories.reduce((max, c) => Math.max(max, c.sortOrder), 0);

  const categories: PlannedCategory[] = [];
  for (const category of menu) {
    const existing = categoryByName.get(normalizeName(category.name)) ?? null;
    const sortOrder = existing ? existing.sortOrder : ++nextCategoryOrder;
    let nextProductOrder = existing ? existingProducts.filter((p) => p.categoryId === existing.id).reduce((max, p) => Math.max(max, p.sortOrder), 0) : 0;

    const planned: PlannedCategory = { name: category.name, existingId: existing?.id ?? null, sortOrder, products: [], skippedProducts: [] };
    for (const product of category.items) {
      const key = normalizeName(product.name);
      if (productNames.has(key)) {
        planned.skippedProducts.push(product.name);
        continue;
      }
      productNames.add(key); // o mesmo nome duas vezes na própria lista também não duplica
      planned.products.push({ name: product.name, priceCents: product.priceCents, sortOrder: ++nextProductOrder });
    }
    categories.push(planned);
  }

  return {
    categories,
    newCategoryCount: categories.filter((c) => c.existingId === null).length,
    existingCategoryCount: categories.filter((c) => c.existingId !== null).length,
    newProductCount: categories.reduce((n, c) => n + c.products.length, 0),
    skippedProductCount: categories.reduce((n, c) => n + c.skippedProducts.length, 0),
  };
}
