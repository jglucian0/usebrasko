import { and, asc, eq, inArray, isNotNull } from "drizzle-orm";

import { groupDuplicateAddons } from "@/core/inventory/addon-groups";
import { findRecipeCycle } from "@/core/inventory/recipe-graph";
import { db } from "@/infra/db";
import { addonGroups, addons, ingredients, productRecipes, products } from "@/infra/db/schema";

export type RecipeTarget = {
  kind: "PRODUCT" | "ADDON";
  id: string;
  name: string;
  group: string;
  /** Adicional copiado em vários produtos: todos os ids iguais (a ficha vale para todos). */
  memberIds?: string[];
  /** Produtos em que o adicional aparece. */
  usedIn?: string[];
  /** As cópias têm fichas diferentes (ou algumas sem ficha): salvar iguala todas. */
  divergent?: boolean;
};
/** Uma linha da ficha: um insumo OU outro produto como componente (exatamente um dos dois). */
export type RecipeEditorLine = { ingredientId?: string | null; componentProductId?: string | null; netQty: number; wasteFactor: number };

/** Produtos e adicionais do cardápio + a ficha de cada um (para a tela de fichas técnicas). */
export async function loadRecipeEditorData(tenantId: string): Promise<{
  targets: RecipeTarget[];
  recipes: Record<string, RecipeEditorLine[]>;
}> {
  const [prods, adds, lines] = await Promise.all([
    db.select({ id: products.id, name: products.name }).from(products).where(eq(products.tenantId, tenantId)).orderBy(asc(products.name)),
    db
      .select({ id: addons.id, name: addons.name, group: addonGroups.name, productName: products.name, priceCents: addons.priceCents })
      .from(addons)
      .innerJoin(addonGroups, eq(addonGroups.id, addons.addonGroupId))
      .innerJoin(products, eq(products.id, addonGroups.productId))
      .where(eq(addons.tenantId, tenantId))
      .orderBy(asc(addonGroups.name), asc(addons.name)),
    db.select().from(productRecipes).where(eq(productRecipes.tenantId, tenantId)),
  ]);

  const raw: Record<string, RecipeEditorLine[]> = {};
  for (const l of lines) {
    const key = l.productId ? `PRODUCT:${l.productId}` : `ADDON:${l.addonId}`;
    (raw[key] ??= []).push({ ingredientId: l.ingredientId, componentProductId: l.componentProductId, netQty: l.netQtyBaseUnit, wasteFactor: Number(l.wasteFactor) });
  }

  // Adicionais iguais (cópias por produto) viram UM item; a ficha mostrada é a primeira cópia que tem ficha.
  const signature = (ls: RecipeEditorLine[] | undefined) =>
    JSON.stringify([...(ls ?? [])].map((l) => [l.ingredientId ?? "", l.componentProductId ?? "", l.netQty, l.wasteFactor]).sort());
  const recipes: Record<string, RecipeEditorLine[]> = {};
  for (const [key, value] of Object.entries(raw)) if (key.startsWith("PRODUCT:")) recipes[key] = value;
  const addonTargets: RecipeTarget[] = groupDuplicateAddons(adds).map((c) => {
    const withRecipe = c.memberIds.find((id) => (raw[`ADDON:${id}`]?.length ?? 0) > 0);
    if (withRecipe) recipes[`ADDON:${c.id}`] = raw[`ADDON:${withRecipe}`];
    const sigs = new Set(c.memberIds.map((id) => signature(raw[`ADDON:${id}`])));
    return {
      kind: "ADDON" as const,
      id: c.id,
      name: c.name,
      group: `Adicionais — ${c.group}`,
      ...(c.memberIds.length > 1 ? { memberIds: c.memberIds, usedIn: c.usedIn, divergent: sigs.size > 1 } : {}),
    };
  });
  return {
    targets: [...prods.map((p) => ({ kind: "PRODUCT" as const, id: p.id, name: p.name, group: "Produtos" })), ...addonTargets],
    recipes,
  };
}

export type SaveRecipeResult = { ok: true } | { ok: false; error: string };

/** Substitui a ficha do produto/adicional (apaga e regrava no mesmo lote). Valida que alvo e insumos são do tenant. */
export async function saveRecipe(
  tenantId: string,
  /** `memberIds` (só adicional): todas as cópias iguais; a ficha é gravada em cada uma. */
  target: { kind: "PRODUCT" | "ADDON"; id: string; memberIds?: readonly string[] },
  lines: readonly RecipeEditorLine[],
): Promise<SaveRecipeResult> {
  const addonIds = target.kind === "ADDON" ? [...new Set(target.memberIds && target.memberIds.length > 0 ? target.memberIds : [target.id])] : [];
  if (target.kind === "ADDON" && !addonIds.includes(target.id)) return { ok: false, error: "Adicional inválido." };
  const owned =
    target.kind === "PRODUCT"
      ? await db.select({ id: products.id }).from(products).where(and(eq(products.id, target.id), eq(products.tenantId, tenantId))).limit(1)
      : await db.select({ id: addons.id }).from(addons).where(and(inArray(addons.id, addonIds), eq(addons.tenantId, tenantId)));
  if (owned.length === 0 || (target.kind === "ADDON" && owned.length !== addonIds.length)) return { ok: false, error: "Produto ou adicional não encontrado." };

  if (lines.some((l) => !!l.ingredientId === !!l.componentProductId)) return { ok: false, error: "Cada linha precisa de um insumo OU de um produto." };
  const ids = lines.flatMap((l) => (l.ingredientId ? [l.ingredientId] : []));
  const compIds = lines.flatMap((l) => (l.componentProductId ? [l.componentProductId] : []));
  if (new Set(ids).size !== ids.length) return { ok: false, error: "Há insumo repetido na ficha." };
  if (new Set(compIds).size !== compIds.length) return { ok: false, error: "Há produto repetido na ficha." };
  if (ids.length > 0) {
    const valid = await db
      .select({ id: ingredients.id })
      .from(ingredients)
      .where(and(eq(ingredients.tenantId, tenantId), inArray(ingredients.id, ids)));
    if (valid.length !== ids.length) return { ok: false, error: "Insumo não encontrado." };
  }
  if (compIds.length > 0) {
    const valid = await db
      .select({ id: products.id })
      .from(products)
      .where(and(eq(products.tenantId, tenantId), inArray(products.id, compIds)));
    if (valid.length !== compIds.length) return { ok: false, error: "Produto não encontrado." };
    // Só produto pode ser componente; ele não pode conter a si mesmo, direta ou indiretamente (A em B e B em A).
    if (target.kind === "PRODUCT") {
      const edges = await db
        .select({ product: productRecipes.productId, component: productRecipes.componentProductId })
        .from(productRecipes)
        .where(and(eq(productRecipes.tenantId, tenantId), isNotNull(productRecipes.productId), isNotNull(productRecipes.componentProductId)));
      const graph = new Map<string, string[]>();
      for (const e of edges) {
        if (e.product === target.id || !e.product || !e.component) continue; // a ficha do alvo está sendo substituída
        graph.set(e.product, [...(graph.get(e.product) ?? []), e.component]);
      }
      if (findRecipeCycle(target.id, compIds, graph)) {
        return { ok: false, error: "Esse produto não pode ficar dentro dele mesmo: um dos produtos escolhidos já usa este (direta ou indiretamente)." };
      }
    }
  }

  const where = and(
    eq(productRecipes.tenantId, tenantId),
    target.kind === "PRODUCT" ? eq(productRecipes.productId, target.id) : inArray(productRecipes.addonId, addonIds),
  );
  const del = db.delete(productRecipes).where(where);
  if (lines.length === 0) {
    await del;
    return { ok: true };
  }
  await db.batch([
    del,
    db.insert(productRecipes).values(
      (target.kind === "PRODUCT" ? [target.id] : addonIds).flatMap((ownerId) =>
        lines.map((l) => ({
          tenantId,
          productId: target.kind === "PRODUCT" ? ownerId : null,
          addonId: target.kind === "ADDON" ? ownerId : null,
          ingredientId: l.ingredientId ?? null,
          componentProductId: l.componentProductId ?? null,
          netQtyBaseUnit: l.netQty,
          wasteFactor: l.wasteFactor.toFixed(3),
        })),
      ),
    ),
  ]);
  return { ok: true };
}
