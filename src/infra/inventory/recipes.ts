import { and, asc, eq, inArray } from "drizzle-orm";

import { db } from "@/infra/db";
import { addonGroups, addons, ingredients, productRecipes, products } from "@/infra/db/schema";

export type RecipeTarget = { kind: "PRODUCT" | "ADDON"; id: string; name: string; group: string };
export type RecipeEditorLine = { ingredientId: string; netQty: number; wasteFactor: number };

/** Produtos e adicionais do cardápio + a ficha de cada um (para a tela de fichas técnicas). */
export async function loadRecipeEditorData(tenantId: string): Promise<{
  targets: RecipeTarget[];
  recipes: Record<string, RecipeEditorLine[]>;
}> {
  const [prods, adds, lines] = await Promise.all([
    db.select({ id: products.id, name: products.name }).from(products).where(eq(products.tenantId, tenantId)).orderBy(asc(products.name)),
    db
      .select({ id: addons.id, name: addons.name, group: addonGroups.name })
      .from(addons)
      .innerJoin(addonGroups, eq(addonGroups.id, addons.addonGroupId))
      .where(eq(addons.tenantId, tenantId))
      .orderBy(asc(addonGroups.name), asc(addons.name)),
    db.select().from(productRecipes).where(eq(productRecipes.tenantId, tenantId)),
  ]);

  const recipes: Record<string, RecipeEditorLine[]> = {};
  for (const l of lines) {
    const key = l.productId ? `PRODUCT:${l.productId}` : `ADDON:${l.addonId}`;
    (recipes[key] ??= []).push({ ingredientId: l.ingredientId, netQty: l.netQtyBaseUnit, wasteFactor: Number(l.wasteFactor) });
  }
  return {
    targets: [
      ...prods.map((p) => ({ kind: "PRODUCT" as const, id: p.id, name: p.name, group: "Produtos" })),
      ...adds.map((a) => ({ kind: "ADDON" as const, id: a.id, name: a.name, group: `Adicionais — ${a.group}` })),
    ],
    recipes,
  };
}

export type SaveRecipeResult = { ok: true } | { ok: false; error: string };

/** Substitui a ficha do produto/adicional (apaga e regrava no mesmo lote). Valida que alvo e insumos são do tenant. */
export async function saveRecipe(
  tenantId: string,
  target: { kind: "PRODUCT" | "ADDON"; id: string },
  lines: readonly RecipeEditorLine[],
): Promise<SaveRecipeResult> {
  const owned =
    target.kind === "PRODUCT"
      ? await db.select({ id: products.id }).from(products).where(and(eq(products.id, target.id), eq(products.tenantId, tenantId))).limit(1)
      : await db.select({ id: addons.id }).from(addons).where(and(eq(addons.id, target.id), eq(addons.tenantId, tenantId))).limit(1);
  if (owned.length === 0) return { ok: false, error: "Produto ou adicional não encontrado." };

  const ids = [...new Set(lines.map((l) => l.ingredientId))];
  if (ids.length !== lines.length) return { ok: false, error: "Há insumo repetido na ficha." };
  if (ids.length > 0) {
    const valid = await db
      .select({ id: ingredients.id })
      .from(ingredients)
      .where(and(eq(ingredients.tenantId, tenantId), inArray(ingredients.id, ids)));
    if (valid.length !== ids.length) return { ok: false, error: "Insumo não encontrado." };
  }

  const where = and(
    eq(productRecipes.tenantId, tenantId),
    target.kind === "PRODUCT" ? eq(productRecipes.productId, target.id) : eq(productRecipes.addonId, target.id),
  );
  const del = db.delete(productRecipes).where(where);
  if (lines.length === 0) {
    await del;
    return { ok: true };
  }
  await db.batch([
    del,
    db.insert(productRecipes).values(
      lines.map((l) => ({
        tenantId,
        productId: target.kind === "PRODUCT" ? target.id : null,
        addonId: target.kind === "ADDON" ? target.id : null,
        ingredientId: l.ingredientId,
        netQtyBaseUnit: l.netQty,
        wasteFactor: l.wasteFactor.toFixed(3),
      })),
    ),
  ]);
  return { ok: true };
}
