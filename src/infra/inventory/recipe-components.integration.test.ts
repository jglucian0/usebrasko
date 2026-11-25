/**
 * Combo usando a ficha do lanche como componente (SQL real): baixa de estoque pelo pedido, salvamento da ficha
 * com validações (próprio produto, ciclo, outro tenant) e leitura para o editor.
 */
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { productRecipes, stockMovements } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { ingredientState, seedIngredient, seedOrder, seedProduct, seedRecipe, seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());

import { loadRecipeEditorData, saveRecipe } from "./recipes";
import { syncOrderStock } from "./stock";

let tenantId: string;
let carne: string;
let pao: string;
let refri: string;
let burger: string;
let combo: string;

beforeEach(async () => {
  await resetTestDb();
  const { db } = await getTestDb();
  tenantId = await seedTenant(db);
  carne = await seedIngredient(db, tenantId, { name: "Carne", stock: 10_000, avgCostMicro: 4_000_000 });
  pao = await seedIngredient(db, tenantId, { name: "Pão", baseUnit: "UN", stock: 100, avgCostMicro: 50_000_000 });
  refri = await seedIngredient(db, tenantId, { name: "Refri", baseUnit: "UN", stock: 50, avgCostMicro: 200_000_000 });
  burger = await seedProduct(db, tenantId, "X-Burger");
  combo = await seedProduct(db, tenantId, "Combo Duplo");
  await seedRecipe(db, tenantId, { productId: burger }, [
    { ingredientId: carne, netQty: 120, wasteFactor: "1.250" },
    { ingredientId: pao, netQty: 1 },
  ]);
});

describe("baixa de estoque de combo", () => {
  it("combo = 2 X-Burgers (componente) + refri: baixa pela ficha do lanche, sem repetir ingredientes", async () => {
    const { db } = await getTestDb();
    await seedRecipe(db, tenantId, { productId: combo }, [{ componentProductId: burger, netQty: 2 }, { ingredientId: refri, netQty: 1 }]);
    const order = await seedOrder(db, tenantId, { status: "RECEIVED", items: [{ productId: combo, quantity: 3 }] });
    await syncOrderStock(order.id);

    expect((await ingredientState(db, carne)).stock).toBe(10_000 - 3 * 2 * 150);
    expect((await ingredientState(db, pao)).stock).toBe(100 - 6);
    expect((await ingredientState(db, refri)).stock).toBe(50 - 3);
    // idempotente
    await syncOrderStock(order.id);
    expect((await ingredientState(db, pao)).stock).toBe(94);
    expect(await db.select().from(stockMovements).where(eq(stockMovements.sourceId, order.id))).toHaveLength(3);
  });

  it("mudar a ficha do lanche reflete no combo na hora (sem recadastrar)", async () => {
    const { db } = await getTestDb();
    await seedRecipe(db, tenantId, { productId: combo }, [{ componentProductId: burger, netQty: 1 }]);
    expect(await saveRecipe(tenantId, { kind: "PRODUCT", id: burger }, [{ ingredientId: carne, netQty: 200, wasteFactor: 1 }])).toEqual({ ok: true });
    const order = await seedOrder(db, tenantId, { status: "RECEIVED", items: [{ productId: combo, quantity: 1 }] });
    await syncOrderStock(order.id);
    expect((await ingredientState(db, carne)).stock).toBe(10_000 - 200);
    expect((await ingredientState(db, pao)).stock).toBe(100); // pão saiu da ficha
  });
});

describe("saveRecipe com componentes", () => {
  it("salva e o editor devolve a linha de componente", async () => {
    const r = await saveRecipe(tenantId, { kind: "PRODUCT", id: combo }, [
      { componentProductId: burger, netQty: 2, wasteFactor: 1 },
      { ingredientId: refri, netQty: 1, wasteFactor: 1 },
    ]);
    expect(r).toEqual({ ok: true });
    const data = await loadRecipeEditorData(tenantId);
    const lines = data.recipes[`PRODUCT:${combo}`];
    expect(lines).toHaveLength(2);
    expect(lines).toContainEqual({ ingredientId: null, componentProductId: burger, netQty: 2, wasteFactor: 1 });
    expect(lines).toContainEqual({ ingredientId: refri, componentProductId: null, netQty: 1, wasteFactor: 1 });
  });

  it("recusa produto dentro dele mesmo e ciclo (A em B, B em A)", async () => {
    expect(await saveRecipe(tenantId, { kind: "PRODUCT", id: combo }, [{ componentProductId: combo, netQty: 1, wasteFactor: 1 }])).toMatchObject({ ok: false });
    expect((await saveRecipe(tenantId, { kind: "PRODUCT", id: combo }, [{ componentProductId: burger, netQty: 1, wasteFactor: 1 }])).ok).toBe(true);
    const back = await saveRecipe(tenantId, { kind: "PRODUCT", id: burger }, [{ componentProductId: combo, netQty: 1, wasteFactor: 1 }]);
    expect(back).toMatchObject({ ok: false });
    expect((back as { error: string }).error).toMatch(/dentro/i);
    // a ficha do lanche continua como estava
    const { db } = await getTestDb();
    const rows = await db.select().from(productRecipes).where(and(eq(productRecipes.tenantId, tenantId), eq(productRecipes.productId, burger)));
    expect(rows).toHaveLength(2);
  });

  it("recusa produto de outro tenant, componente repetido e linha sem insumo nem componente", async () => {
    const { db } = await getTestDb();
    const other = await seedTenant(db);
    const foreign = await seedProduct(db, other, "Lanche alheio");
    expect(await saveRecipe(tenantId, { kind: "PRODUCT", id: combo }, [{ componentProductId: foreign, netQty: 1, wasteFactor: 1 }])).toMatchObject({ ok: false });
    expect(
      await saveRecipe(tenantId, { kind: "PRODUCT", id: combo }, [
        { componentProductId: burger, netQty: 1, wasteFactor: 1 },
        { componentProductId: burger, netQty: 2, wasteFactor: 1 },
      ]),
    ).toMatchObject({ ok: false });
    expect(await saveRecipe(tenantId, { kind: "PRODUCT", id: combo }, [{ netQty: 1, wasteFactor: 1 }])).toMatchObject({ ok: false });
  });

  it("adicional também pode usar um produto como componente", async () => {
    const { db } = await getTestDb();
    const { seedAddon } = await import("@/test/seed");
    const addon = await seedAddon(db, tenantId, combo, "Mais um burger");
    expect(await saveRecipe(tenantId, { kind: "ADDON", id: addon }, [{ componentProductId: burger, netQty: 1, wasteFactor: 1 }])).toEqual({ ok: true });
    const order = await seedOrder(db, tenantId, { status: "RECEIVED", items: [{ productId: combo, quantity: 1, addons: [{ addonId: addon, quantity: 1 }] }] });
    await syncOrderStock(order.id);
    expect((await ingredientState(db, pao)).stock).toBe(99);
  });
});

describe("adicionais duplicados (mesma ficha em várias cópias)", () => {
  it("editor mostra um só; salvar aplica a ficha em todas as cópias e a baixa funciona em qualquer produto", async () => {
    const { db } = await getTestDb();
    const { seedAddon } = await import("@/test/seed");
    const burgerB = await seedProduct(db, tenantId, "X-Bacon B");
    // "Bacon" copiado em dois produtos (mesmo grupo/preço pelo seed)
    const a1 = await seedAddon(db, tenantId, burger, "Bacon extra");
    const a2 = await seedAddon(db, tenantId, burgerB, "Bacon extra");
    const bacon = await seedIngredient(db, tenantId, { name: "Bacon", stock: 1000, avgCostMicro: 5_000_000 });

    const before = (await loadRecipeEditorData(tenantId)).targets.filter((t) => t.kind === "ADDON" && t.name === "Bacon extra");
    expect(before.length).toBeGreaterThanOrEqual(1);

    const r = await saveRecipe(tenantId, { kind: "ADDON", id: a1, memberIds: [a1, a2] }, [{ ingredientId: bacon, netQty: 30, wasteFactor: 1 }]);
    expect(r).toEqual({ ok: true });
    const rows = await db.select().from(productRecipes).where(eq(productRecipes.tenantId, tenantId));
    expect(rows.filter((x) => x.addonId === a1 || x.addonId === a2)).toHaveLength(2);

    const order = await seedOrder(db, tenantId, { status: "RECEIVED", items: [{ productId: burgerB, quantity: 1, addons: [{ addonId: a2, quantity: 1 }] }] });
    await syncOrderStock(order.id);
    expect((await ingredientState(db, bacon)).stock).toBe(970);

    // salvar de novo substitui (não acumula) em todas as cópias
    await saveRecipe(tenantId, { kind: "ADDON", id: a1, memberIds: [a1, a2] }, [{ ingredientId: bacon, netQty: 40, wasteFactor: 1 }]);
    const again = await db.select().from(productRecipes).where(and(eq(productRecipes.tenantId, tenantId), eq(productRecipes.ingredientId, bacon)));
    expect(again.map((x) => x.netQtyBaseUnit)).toEqual([40, 40]);
  });

  it("recusa cópia de outro tenant, id canônico fora da lista e lista vazia de linhas apaga em todas", async () => {
    const { db } = await getTestDb();
    const { seedAddon } = await import("@/test/seed");
    const other = await seedTenant(db);
    const foreignProduct = await seedProduct(db, other, "Alheio");
    const foreign = await seedAddon(db, other, foreignProduct, "Bacon extra");
    const mine = await seedAddon(db, tenantId, burger, "Bacon extra");
    const bacon = await seedIngredient(db, tenantId, { name: "Bacon" });
    expect(await saveRecipe(tenantId, { kind: "ADDON", id: mine, memberIds: [mine, foreign] }, [{ ingredientId: bacon, netQty: 1, wasteFactor: 1 }])).toMatchObject({ ok: false });
    expect(await saveRecipe(tenantId, { kind: "ADDON", id: mine, memberIds: [foreign] }, [])).toMatchObject({ ok: false });
    await saveRecipe(tenantId, { kind: "ADDON", id: mine, memberIds: [mine] }, [{ ingredientId: bacon, netQty: 1, wasteFactor: 1 }]);
    expect(await saveRecipe(tenantId, { kind: "ADDON", id: mine, memberIds: [mine] }, [])).toEqual({ ok: true });
    expect(await db.select().from(productRecipes).where(eq(productRecipes.addonId, mine))).toHaveLength(0);
  });
});
