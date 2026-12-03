import { randomBytes } from "node:crypto";

import { and, eq, gt } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/infra/db";
import { abandonedCarts, type SavedCartItem } from "@/infra/db/schema";

/** O link do carrinho vale por este tempo depois da última alteração. */
export const SAVED_CART_TTL_MS = 3 * 24 * 60 * 60 * 1000;

const savedItemsSchema = z
  .array(
    z.object({
      productId: z.string().uuid(),
      name: z.string().trim().min(1).max(80),
      quantity: z.number().int().min(1).max(50),
      addons: z
        .array(z.object({ addonId: z.string().uuid(), quantity: z.number().int().min(1).max(20) }))
        .max(40)
        .default([]),
      note: z.string().trim().max(140).nullish(),
    }),
  )
  .min(1)
  .max(50);

export function parseSavedItems(raw: unknown): SavedCartItem[] | null {
  const parsed = savedItemsSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** Token do botão do template: opaco, sem dado do cliente (o carrinho só existe no servidor). */
export const newCartToken = (): string => randomBytes(16).toString("base64url");

/** Grava (ou atualiza) o carrinho do cliente identificado. O token se mantém enquanto o carrinho existir. */
export async function saveCartSnapshot(tenantId: string, customerId: string, items: SavedCartItem[]): Promise<void> {
  await db
    .insert(abandonedCarts)
    .values({ tenantId, customerId, token: newCartToken(), items })
    .onConflictDoUpdate({ target: abandonedCarts.customerId, set: { items, updatedAt: new Date() } });
}

/** Cliente fez o pedido: o carrinho salvo deixa de valer. */
export async function deleteCartSnapshot(customerId: string): Promise<void> {
  await db.delete(abandonedCarts).where(eq(abandonedCarts.customerId, customerId));
}

/** De qual loja é o carrinho deste link (o token é opaco e único): só para levar a visita ao endereço dela. */
export async function findCartTenantId(token: string): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  const [row] = await db.select({ tenantId: abandonedCarts.tenantId }).from(abandonedCarts).where(eq(abandonedCarts.token, token)).limit(1);
  return row?.tenantId ?? null;
}

export async function loadCartSnapshotByToken(tenantId: string, token: string) {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  const [row] = await db
    .select()
    .from(abandonedCarts)
    .where(
      and(
        eq(abandonedCarts.tenantId, tenantId),
        eq(abandonedCarts.token, token),
        gt(abandonedCarts.updatedAt, new Date(Date.now() - SAVED_CART_TTL_MS)),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function loadCartSnapshotForCustomer(tenantId: string, customerId: string) {
  const [row] = await db
    .select()
    .from(abandonedCarts)
    .where(and(eq(abandonedCarts.tenantId, tenantId), eq(abandonedCarts.customerId, customerId)))
    .limit(1);
  return row ?? null;
}
