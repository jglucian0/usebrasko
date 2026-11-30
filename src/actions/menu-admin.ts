"use server";

import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { getActiveAdminSession } from "@/infra/auth/active-session";
import { db } from "@/infra/db";
import { categories } from "@/infra/db/schema";
import { CACHE_TAGS, revalidateStoreCache } from "@/lib/cache/cache-tags";

import { failure, fromZod, success, type ActionResult } from "./result";

/* Ordem das categorias do cardápio (somente OWNER). Arquivo próprio: admin.ts já é grande demais para o compilador. */

const reorderCategoriesSchema = z.object({ orderedIds: z.array(z.string().uuid()).min(1).max(100) });

export async function reorderCategories(input: unknown): Promise<ActionResult> {
  const session = await getActiveAdminSession();
  if (!session) return failure("Sessão expirada. Faça login novamente.");
  if (session.role !== "OWNER") return failure("Somente o proprietário pode fazer isso.");
  const parsed = reorderCategoriesSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const { orderedIds } = parsed.data;
  if (new Set(orderedIds).size !== orderedIds.length) return failure("Lista de categorias inválida.");

  const owned = await db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.tenantId, session.tenantId), inArray(categories.id, orderedIds)));
  if (owned.length !== orderedIds.length) return failure("Categoria não encontrada.");

  await Promise.all(
    orderedIds.map((id, index) =>
      db
        .update(categories)
        .set({ sortOrder: index + 1 })
        .where(and(eq(categories.id, id), eq(categories.tenantId, session.tenantId))),
    ),
  );
  revalidateStoreCache(CACHE_TAGS.menu);
  return success(null);
}
