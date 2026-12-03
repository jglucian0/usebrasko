/**
 * Cardápio inicial da "Divino Burguer" (carga ÚNICA, feita por `scripts/seed-divino-burguer.ts`). Sem fotos:
 * `imageUrl` fica nulo. A ordem das listas É a ordem de exibição. Dados + planejamento puros (sem banco),
 * para a carga ser idempotente e testável. Preços em centavos.
 */
import { normalizeName, planSeed, type ExistingCategory, type ExistingProduct } from "./armazem-dona-luiza";

export type DivinoItem = { name: string; priceCents: number; description: string };
export type DivinoCategory = { name: string; withAddons: boolean; items: DivinoItem[] };

const item = (name: string, priceCents: number, description: string): DivinoItem => ({ name, priceCents, description });

export const ADDON_GROUP = { name: "Turbine seu Lanche (Adicionais)", minSelections: 0, maxSelections: 15 } as const;

export const DIVINO_ADDONS: Array<{ name: string; priceCents: number }> = [
  { name: "Adicional de Alface", priceCents: 200 },
  { name: "Adicional de Tomate", priceCents: 200 },
  { name: "Adicional de Milho", priceCents: 300 },
  { name: "Adicional de Ovo", priceCents: 300 },
  { name: "Adicional de Salsicha", priceCents: 300 },
  { name: "Adicional de Cheddar", priceCents: 400 },
  { name: "Adicional de Picles", priceCents: 500 },
  { name: "Adicional de Batata Palha", priceCents: 500 },
  { name: "Adicional de Molho Artesanal", priceCents: 500 },
  { name: "Adicional de Calabresa", priceCents: 700 },
  { name: "Adicional de Frango Desfiado", priceCents: 800 },
  { name: "Adicional de Hambúrguer", priceCents: 1200 },
  { name: "Adicional de Bacon", priceCents: 1200 },
  { name: "Adicional de Alcatra em Cubos", priceCents: 2000 },
  { name: "Adicional de Fraldinha em Cubos", priceCents: 2200 },
];

export const DIVINO_MENU: DivinoCategory[] = [
  {
    name: "Combos",
    withAddons: true,
    items: [
      item("Combo Burger Salada + Batata Frita", 2890, "O clássico que nunca falha: nosso Burger Salada artesanal acompanhado de uma porção crocante de batata frita individual."),
      item("Combo 1 Burger Salada + Batata Frita + Coca-Cola Lata", 3740, "Refeição completa: Burger Salada suculento, batata frita crocante e 1 Coca-Cola Lata 350ml bem gelada."),
      item("Combo 2 Dogs Calabresa", 3999, "Perfeito para dividir: dois Hot Dogs Artesanais de Calabresa completos com salsicha, queijo, milho, batata palha e molho artesanal."),
      item("Combo 3 Dogs Simples", 4490, "Para matar a fome da galera: três Hot Dogs Simples prensados com salsicha, tomate, ketchup, mostarda e nosso molho artesanal."),
      item("Combo 3 Burgers Bacon + Coca-Cola 2L", 11700, "O combo família da Divino: três Burgers Bacon artesanais preparados na hora acompanhados de 1 Coca-Cola 2 Litros gelada."),
      item("Combo 1 Kids Simples + Batata Frita + Coca-Cola 200ml", 2590, "Na medida certa para os pequenos: Burger Kids Simples (65g), porção de batata frita e 1 Coca-Cola Pet 200ml."),
      item("Combo 1 Kids Salada + Batata Frita + Coca-Cola Lata", 3040, "Versão completa para a criançada: Burger Kids Salada (65g) com queijo, alface e tomate, batata frita e 1 Coca-Cola Lata."),
    ],
  },
  {
    name: "Burgers Artesanais",
    withAddons: true,
    items: [
      item("X-Alcatra Cheddar Bacon", 4700, "Pão macio, suculentos cubos de alcatra grelhados na chapa, fatias crocantes de bacon e generosa camada de cheddar cremoso."),
      item("Burger Duplo Cheddar Bacon", 4500, "Pão selado na manteiga, dois hambúrgueres artesanais suculentos, bacon crocante e muito queijo cheddar derretido."),
      item("X-Fraldinha na Mostarda", 4400, "Pão macio recheado com fraldinha em cubos grelhada, toque especial de mostarda, requeijão cremoso, queijo derretido e molho artesanal."),
      item("Burger Costela", 4200, "Pão de hambúrguer macio, costela bovina desfiada e temperada, queijo derretido, alface fresca, tomate e molho artesanal."),
      item("X-Alcatra", 3900, "Pão macio, cubos selecionados de alcatra na chapa, queijo derretido, alface americana, tomate fresco e molho artesanal."),
      item("Burger Duplo", 3500, "Para quem tem fome de verdade: pão macio, dois hambúrgueres artesanais, queijo derretido e nosso molho exclusivo da casa."),
      item("Burger Smash Doritos", 3600, "Pão macio, hambúrguer artesanal prensado, cheddar cremoso, tiras crocantes de bacon e Doritos para dar aquele toque crocante."),
      item("Burger Simples Cheddar Bacon", 3600, "Combinação direta e irresistível: pão macio, hambúrguer artesanal, queijo cheddar derretido e fatias de bacon crocante."),
      item("Burger Bacon", 3500, "Pão de hambúrguer, carne artesanal suculenta, bacon crocante, queijo derretido, alface, tomate e molho artesanal."),
      item("Burger Picles Prime", 3200, "Pão macio, hambúrguer artesanal, cheddar cremoso, picles fatiados, bacon crocante e nosso molho Mustard House levemente adocicado."),
      item("Smash Cordeiro", 3200, "Pão smash (65g), hambúrguer artesanal de cordeiro (75g), alface fresca, queijo derretido, cebola caramelizada e molho especial."),
      item("Burger Calabresa", 3000, "Pão de hambúrguer, carne artesanal, calabresa fatiada e acebolada na chapa, queijo, alface, tomate e molho artesanal."),
      item("Burger Frango", 3200, "Pão macio, filé de frango grelhado e suculento, queijo derretido, alface fresca, tomate e molho artesanal."),
      item("Burger Egg", 3000, "Pão de hambúrguer, carne artesanal, dois ovos fritos na chapa, queijo derretido, alface, tomate e molho artesanal."),
      item("Suíno Burger", 2600, "Pão macio, hambúrguer 100% pernil suíno temperado, queijo derretido, alface, tomate e molho artesanal."),
      item("Burger Salada", 2600, "O clássico artesanal: pão macio, hambúrguer suculento, queijo derretido, alface fresca, tomate e molho da casa."),
      item("Burger Simples", 2300, "Essencial e saboroso: pão macio, hambúrguer artesanal, queijo derretido e nosso molho artesanal."),
    ],
  },
  {
    name: "Hot Dogs Artesanais",
    withAddons: true,
    items: [
      item("Dog Fraldinha na Mostarda", 4400, "Pão de hot dog macio, cubos de fraldinha grelhados, mostarda, requeijão cremoso, queijo derretido e molho artesanal."),
      item("Dog Alcatra", 4100, "Pão macio, salsicha, cubos de alcatra grelhados na chapa, ketchup, mostarda e nosso molho artesanal."),
      item("Dog Cheddar Bacon BBQ", 3600, "Pão macio, salsicha, cheddar cremoso, bacon crocante e finalização com molho Barbecue defumado."),
      item("Dog Costela", 3300, "Pão macio, salsicha, costela bovina desfiada e suculenta, ketchup, mostarda, queijo derretido e molho especial."),
      item("Dog Frango Bacon", 3000, "Pão macio, salsicha, tomate fresco, frango desfiado temperado, bacon crocante, ketchup, mostarda e molho artesanal."),
      item("Dog Frango Calabresa", 2700, "Pão macio, salsicha, tomate fresco, frango desfiado, calabresa fatiada, ketchup, mostarda e molho artesanal."),
      item("Dog Burger", 2700, "O encontro perfeito: pão de hot dog, salsicha, hambúrguer artesanal grelhado, ketchup, mostarda, queijo e molho artesanal."),
      item("Dog Bacon", 2500, "Pão macio, salsicha, tomate fresco, tiras de bacon crocante, ketchup, mostarda e molho artesanal."),
      item("Dog Calabresa", 2300, "Pão macio, salsicha, tomate fresco, calabresa grelhada, ketchup, mostarda e molho artesanal."),
      item("Dog Egg", 2300, "Pão macio, salsicha, tomate fresco, dois ovos na chapa, ketchup, mostarda e molho artesanal."),
      item("Dog Frango", 2300, "Pão macio, salsicha, tomate fresco, frango desfiado suculento, ketchup, mostarda e molho artesanal."),
      item("Dog Simples", 1700, "Clássico e bem servido: pão macio, salsicha, tomate fresco, ketchup, mostarda e molho artesanal da casa."),
    ],
  },
  {
    name: "Porções e Acompanhamentos",
    withAddons: false,
    items: [
      item("Batata Frita Individual (Pequena)", 700, "Porção individual de batata frita sequinha e crocante por fora, macia por dentro. Ideal para acompanhar seu lanche."),
      item("Porção de Calabresa Acebolada", 4990, "Generosa porção de calabresa fatiada grelhada na chapa com queijo fundido, tomate fresco e temperos especiais."),
      item("Porção de Peito de Frango em Cubos", 4990, "Cubos suculentos de peito de frango grelhados e bem temperados, perfeitos para compartilhar na mesa ou em casa."),
    ],
  },
  {
    name: "Linha Fit (Low Carb)",
    withAddons: true,
    items: [
      item("Fit Burger Frango", 3000, "Opção leve sem pão: folhas frescas de alface americana, tomate, filé de frango grelhado, queijo derretido e molho especial."),
      item("Fit Burger Egg", 2900, "Opção proteica sem pão: alface americana crocante, ovo na chapa, hambúrguer artesanal, queijo e molho especial."),
      item("Fit Burger Salada", 2600, "Leve e saboroso sem pão: cama de alface fresca, tomate, hambúrguer artesanal suculento, molho especial e queijo."),
    ],
  },
  {
    name: "Linha Kids",
    withAddons: true,
    items: [
      item("Kids Alcatra", 2800, "Pão macio tamanho kids, cubos de alcatra grelhados, queijo derretido, alface, tomate e molho artesanal."),
      item("Kids Bacon", 2500, "Pão macio, hambúrguer artesanal (65g), fatias de bacon crocante, queijo, alface, tomate e molho artesanal."),
      item("Kids Duplo", 2400, "Pão macio, dois mini hambúrgueres artesanais (65g cada), queijo derretido e molho artesanal."),
      item("Kids Frango", 2500, "Pão macio, filé de frango grelhado (65g), queijo derretido, alface, tomate e molho artesanal."),
      item("Kids Calabresa", 2300, "Pão macio, hambúrguer artesanal (65g), calabresa fatiada, queijo, alface, tomate e molho artesanal."),
      item("Kids Egg", 2200, "Pão macio, hambúrguer artesanal (65g), ovo na chapa, queijo, alface, tomate e molho artesanal."),
      item("Kids Salada", 1900, "Pão macio, hambúrguer artesanal (65g), queijo derretido, alface fresca, tomate e molho artesanal."),
      item("Kids Simples", 1800, "Pão macio, hambúrguer artesanal (65g), queijo derretido e molho artesanal suave."),
    ],
  },
  {
    name: "Omeletes Tamagoyaki",
    withAddons: true,
    items: [
      item("Omelete de Fraldinha Cremoso com Bacon", 3600, "Omelete estilo oriental fofinho recheado com fraldinha desfiada, bacon crocante, catupiry, queijo e molho artesanal."),
      item("Omelete de Costela Desfiada", 3400, "Ovos batidos preparados na chapa com recheio generoso de costela bovina desfiada, queijo derretido e molho artesanal."),
      item("Omelete de Frango Cremoso", 2600, "Omelete leve e dourado recheado com frango desfiado temperado, catupiry cremoso, queijo e molho artesanal."),
    ],
  },
  {
    name: "Bebidas Não Alcoólicas",
    withAddons: false,
    items: [
      item("Coca-Cola Pet 200ml", 400, "Garrafinha individual de Coca-Cola Original 200ml bem gelada."),
      item("Coca-Cola Lata 350ml", 700, "Refrescante Coca-Cola Original em lata 350ml servida gelada."),
      item("Coca-Cola Zero Lata 350ml", 700, "Todo o sabor de Coca-Cola sem açúcar em lata 350ml gelada."),
      item("Coca-Cola 600ml", 900, "Garrafa 600ml de Coca-Cola Original gelada, ideal para acompanhar seu lanche."),
      item("Coca-Cola Zero 600ml", 900, "Garrafa 600ml de Coca-Cola Sem Açúcar bem gelada."),
      item("Coca-Cola 1 Litro", 1100, "Garrafa 1 Litro de Coca-Cola Original para compartilhar."),
      item("Coca-Cola Zero 1 Litro", 1100, "Garrafa 1 Litro de Coca-Cola Sem Açúcar gelada."),
      item("Coca-Cola 2 Litros", 1800, "Garrafa família 2 Litros de Coca-Cola Original gelada."),
      item("Coca-Cola Zero 2 Litros", 1800, "Garrafa família 2 Litros de Coca-Cola Sem Açúcar gelada."),
      item("Guaraná Antarctica Lata 350ml", 700, "Lata 350ml de Guaraná Antarctica original bem gelado."),
      item("Guaraná Antarctica 600ml", 900, "Garrafa 600ml de Guaraná Antarctica gelado."),
      item("Guaraná Antarctica 1 Litro", 1100, "Garrafa 1 Litro de Guaraná Antarctica gelado."),
      item("Guaraná Antarctica 2 Litros", 1800, "Garrafa família 2 Litros de Guaraná Antarctica gelado."),
      item("Fanta Laranja Lata 350ml", 700, "Lata 350ml de Fanta Laranja refrescante e gelada."),
      item("Fanta Uva Lata 350ml", 700, "Lata 350ml de Fanta Uva bem gelada."),
      item("Sprite Lata 350ml", 700, "Refrigerante sabor limão Sprite em lata 350ml gelada."),
      item("Schweppes Citrus Lata 350ml", 700, "Bebida cítrica levemente amarga e refrescante em lata 350ml."),
      item("Água Tônica Antarctica Lata 350ml", 700, "Água tônica clássica em lata 350ml servida gelada."),
      item("H2OH! Limoneto 500ml", 700, "Bebida levemente gaseificada com suco natural de limão, refrescante e leve."),
      item("Suco Del Valle Maracujá Lata", 700, "Néctar de maracujá gelado em lata, ideal para acompanhar lanches e porções."),
      item("Suco Del Valle Pêssego Lata", 700, "Néctar sabor pêssego bem gelado em lata."),
      item("Suco Del Valle Uva Lata", 700, "Néctar sabor uva encorpado e refrescante em lata."),
      item("Suco Del Valle Manga Lata", 700, "Néctar sabor manga cremoso e gelado em lata."),
      item("Energético Monster Energy 473ml", 1200, "Lata 473ml de Monster Energy tradicional bem gelado."),
      item("Limão com Gelo no Copo", 500, "Copo refrescante preparado na hora com limão fresco fatiado, bastante gelo e adoçado na medida certa."),
      item("Água Mineral sem Gás 500ml", 400, "Garrafa de água mineral natural sem gás gelada."),
      item("Água Mineral com Gás 500ml", 400, "Garrafa de água mineral com gás refrescante e gelada."),
      item("Café Espresso", 500, "Café espresso encorpado e aromático extraído na hora com grãos selecionados."),
    ],
  },
  {
    name: "Sobremesas e Doces",
    withAddons: false,
    items: [
      item("Fatia de Torta Frutas Vermelhas", 1800, "Fatia generosa de torta cremosa com cobertura artesanal de frutas vermelhas levemente ácida e doce na medida certa."),
      item("Fatia de Torta Brigadeiro", 1800, "Massa de cacau fofinha recheada e coberta com brigadeiro cremoso gourmet."),
      item("Fatia de Torta Kinder", 1800, "Massa de chocolate úmida com creme de avelã, mousse de chocolate branco e toque inspirado em Kinder."),
      item("Torta Happy Cake (Fatia)", 1800, "Fatia especial Happy Cake recheada e confeitada, perfeita para fechar a refeição."),
      item("Kinder Bueno", 1200, "Wafer crocante recheado com creme de avelã e coberto com chocolate ao leite."),
      item("Chocolate Suflair", 900, "Chocolate ao leite aerado que derrete na boca a cada mordida."),
      item("KitKat Ao Leite", 800, "Clássico wafer crocante coberto com delicioso chocolate ao leite."),
      item("Confeitos M&M's", 800, "Pastilhas crocantes de chocolate ao leite coloridas."),
      item("Chocolate Prestígio", 700, "Recheio úmido de coco coberto com chocolate ao leite."),
      item("Chocolate Snickers", 700, "Chocolate ao leite recheado com caramelo, nougat e amendoim torrado."),
      item("Trento Chocolate", 600, "Wafer crocante recheado com creme de chocolate e coberto com chocolate ao leite."),
      item("Trento Dark", 600, "Wafer crocante recheado e coberto com chocolate meio amargo intenso."),
      item("Trident Menta", 400, "Goma de mascar sem açúcar sabor menta refrescante."),
      item("Trident Morango", 400, "Goma de mascar sem açúcar sabor morango."),
      item("Trident Hortelã-Menta", 400, "Goma de mascar sem açúcar com frescor intenso de hortelã e menta."),
    ],
  },
  {
    name: "Carta de Vinhos (+18)",
    withAddons: false,
    items: [
      item("Vinho Tinto de Mesa Bordô (750ml)", 3900, "Vinho tinto bordô encorpado e frutado, ideal para harmonizar com carnes vermelhas e queijos."),
      item("Vinho de Mesa Rosé (750ml)", 3900, "Vinho rosé leve, refrescante e frutado para acompanhar momentos especiais."),
      item("Vinho Tinto de Mesa Seco (750ml)", 3900, "Vinho tinto seco de personalidade marcante, excelente acompanhamento para hambúrgueres artesanais."),
      item("Vinho Bordô Zero Açúcar e Zero Álcool (750ml)", 4600, "Todo o sabor e aroma da uva bordô sem açúcar e sem álcool."),
      item("Vinho Tinto de Mesa Sem Álcool (750ml)", 4600, "Vinho tinto suave desalcoolizado, perfeito para brindar sem restrições."),
    ],
  },
];

/** Categoria e produto que já existem (nome normalizado) não são duplicados; produto novo leva a descrição da lista. */
export function planDivinoSeed(existingCategories: ExistingCategory[], existingProducts: ExistingProduct[]) {
  const plan = planSeed(existingCategories, existingProducts, DIVINO_MENU);
  const descriptions = new Map(DIVINO_MENU.flatMap((c) => c.items.map((i) => [normalizeName(i.name), i.description] as const)));
  return {
    ...plan,
    categories: plan.categories.map((c) => ({
      ...c,
      products: c.products.map((p) => ({ ...p, description: descriptions.get(normalizeName(p.name)) as string })),
    })),
  };
}

/** Nomes (normalizados) dos produtos que devem ter o grupo de adicionais. */
export const ADDON_PRODUCT_NAMES: ReadonlySet<string> = new Set(DIVINO_MENU.filter((c) => c.withAddons).flatMap((c) => c.items.map((i) => normalizeName(i.name))));

/** Produtos que ainda precisam do grupo: estão numa categoria marcada e não têm um grupo com o mesmo nome. */
export function productsMissingAddons<T extends { id: string; name: string }>(storeProducts: T[], existingGroups: Array<{ productId: string; name: string }>): T[] {
  const groupKey = normalizeName(ADDON_GROUP.name);
  const withGroup = new Set(existingGroups.filter((g) => normalizeName(g.name) === groupKey).map((g) => g.productId));
  return storeProducts.filter((p) => ADDON_PRODUCT_NAMES.has(normalizeName(p.name)) && !withGroup.has(p.id));
}
