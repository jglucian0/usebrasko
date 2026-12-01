import { describe, expect, it } from "vitest";

import { ARMAZEM_MENU, normalizeName, planSeed, STORE_MIN_ORDER_CENTS } from "./armazem-dona-luiza";

const total = ARMAZEM_MENU.reduce((n, c) => n + c.items.length, 0);

describe("dados do cardápio", () => {
  it("nove categorias, na ordem pedida", () => {
    expect(ARMAZEM_MENU.map((c) => c.name)).toEqual(["Kombuchas", "Lanches", "Bebidas", "Assados", "Sucos", "Doces", "Café", "Bebidas Geladas", "Chás Quente"]);
  });

  it("quantidade por categoria conforme a lista enviada", () => {
    const counts = Object.fromEntries(ARMAZEM_MENU.map((c) => [c.name, c.items.length]));
    // Lanches: o cabeçalho dizia 23, mas a lista enviada tem 29 itens (todos foram cadastrados).
    expect(counts).toEqual({ Kombuchas: 7, Lanches: 29, Bebidas: 16, Assados: 15, Sucos: 11, Doces: 8, Café: 12, "Bebidas Geladas": 4, "Chás Quente": 3 });
    expect(total).toBe(105);
  });

  it("preços inteiros em centavos, positivos", () => {
    for (const c of ARMAZEM_MENU) for (const i of c.items) expect(Number.isInteger(i.priceCents) && i.priceCents > 0, i.name).toBe(true);
  });

  it("conferência de preços da lista", () => {
    const price = (name: string) => ARMAZEM_MENU.flatMap((c) => c.items).find((i) => i.name === name)?.priceCents;
    expect(price("Kombucha Maracujá e Hibisco 400ml Pod")).toBe(1699);
    expect(price("Waffle Nutella com Morango")).toBe(1599);
    expect(price("Pão de Queijo Tradicional 40g")).toBe(250);
    expect(price("Strawberry Protein")).toBe(1800);
    expect(price("Chá de Camomila")).toBe(300);
  });

  it("nenhum nome repetido na carga (nem com acento ou caixa diferentes)", () => {
    const names = ARMAZEM_MENU.flatMap((c) => c.items.map((i) => normalizeName(i.name)));
    expect(new Set(names).size).toBe(names.length);
  });

  it("pedido mínimo de R$ 10,00 em centavos", () => {
    expect(STORE_MIN_ORDER_CENTS).toBe(1000);
  });
});

describe("planSeed (idempotência)", () => {
  it("loja vazia: cria tudo, com ordem sequencial", () => {
    const plan = planSeed([], []);
    expect(plan.newCategoryCount).toBe(9);
    expect(plan.existingCategoryCount).toBe(0);
    expect(plan.newProductCount).toBe(105);
    expect(plan.categories.map((c) => c.sortOrder)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(plan.categories[1].products.map((p) => p.sortOrder).slice(0, 3)).toEqual([1, 2, 3]);
    expect(plan.categories[1].products.at(-1)!.sortOrder).toBe(29);
  });

  it("reexecutar depois da carga não cria nada", () => {
    const first = planSeed([], []);
    const categories = first.categories.map((c, i) => ({ id: `c${i}`, name: c.name, sortOrder: c.sortOrder }));
    const products = first.categories.flatMap((c, i) => c.products.map((p) => ({ categoryId: `c${i}`, name: p.name, sortOrder: p.sortOrder })));
    const second = planSeed(categories, products);
    expect(second.newCategoryCount).toBe(0);
    expect(second.newProductCount).toBe(0);
    expect(second.skippedProductCount).toBe(105);
  });

  it("categoria que já existe (com acento/caixa diferentes) é reaproveitada e só entram os produtos que faltam", () => {
    const plan = planSeed([{ id: "cat-cafe", name: "CAFE", sortOrder: 4 }], [{ categoryId: "cat-cafe", name: "cappuccino armazem", sortOrder: 7 }]);
    const cafe = plan.categories.find((c) => c.name === "Café")!;
    expect(cafe.existingId).toBe("cat-cafe");
    expect(cafe.skippedProducts).toEqual(["Cappuccino Armazém"]);
    expect(cafe.products).toHaveLength(11);
    expect(cafe.products[0].sortOrder).toBe(8); // continua depois do maior que já existe
    expect(plan.newCategoryCount).toBe(8);
  });

  it("categorias novas continuam depois da maior ordem existente", () => {
    const plan = planSeed([{ id: "x", name: "Outra", sortOrder: 5 }], []);
    expect(plan.categories[0].sortOrder).toBe(6);
  });

  it("produto repetido em outra categoria da loja não é duplicado", () => {
    const plan = planSeed([{ id: "o", name: "Outra", sortOrder: 1 }], [{ categoryId: "o", name: "Pão na Chapa", sortOrder: 1 }]);
    expect(plan.categories.find((c) => c.name === "Lanches")!.skippedProducts).toEqual(["Pão na Chapa"]);
  });
});
