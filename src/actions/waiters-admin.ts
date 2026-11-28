"use server";

import bcrypt from "bcryptjs";
import { and, asc, count, eq, gte, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";

import { courierActiveSchema, courierInputSchema, courierPasswordSchema } from "@/core/schemas/admin";
import { getActiveAdminSession } from "@/infra/auth/active-session";
import type { AdminSession } from "@/infra/auth/session";
import { invalidateWaiterCache } from "@/infra/auth/waiter-session";
import { db } from "@/infra/db";
import { startOfStoreDay } from "@/infra/db/admin-orders";
import { orders, tableSessions, waiters } from "@/infra/db/schema";
import { isUniqueViolation } from "@/infra/db/errors";

import { failure, fromZod, success, type ActionResult } from "./result";

/* Gestão dos garçons (somente OWNER). Mesmo desenho dos entregadores: conta própria, só entra em /garcom. */

async function guardOwner<T>(fn: (session: AdminSession) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const session = await getActiveAdminSession();
  if (!session) return failure("Sessão expirada. Faça login novamente.");
  if (session.role !== "OWNER") return failure("Sem permissão para esta ação.");
  return fn(session);
}

export type AdminWaiter = {
  id: string;
  name: string;
  phone: string;
  isActive: boolean;
  createdAt: string;
  /** Pedidos lançados hoje por ele (sem cancelados). */
  ordersToday: number;
};

export async function getAdminWaiters(): Promise<AdminWaiter[]> {
  const session = await getActiveAdminSession();
  if (!session || session.role !== "OWNER") return [];
  const rows = await db
    .select({ id: waiters.id, name: waiters.name, phone: waiters.phone, isActive: waiters.isActive, createdAt: waiters.createdAt })
    .from(waiters)
    .where(eq(waiters.tenantId, session.tenantId))
    .orderBy(asc(waiters.createdAt));
  if (rows.length === 0) return [];

  const today = await db
    .select({ waiterId: orders.waiterId })
    .from(orders)
    .where(and(eq(orders.tenantId, session.tenantId), eq(orders.deliveryType, "DINE_IN"), ne(orders.status, "CANCELED"), isNotNull(orders.waiterId), gte(orders.createdAt, startOfStoreDay())));
  const byWaiter = new Map<string, number>();
  for (const o of today) if (o.waiterId) byWaiter.set(o.waiterId, (byWaiter.get(o.waiterId) ?? 0) + 1);

  return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString(), ordersToday: byWaiter.get(r.id) ?? 0 }));
}

export async function createWaiter(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardOwner(async (session) => {
    const parsed = courierInputSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const { name, phone, password } = parsed.data;
    const passwordHash = await bcrypt.hash(password, 10);
    try {
      const [row] = await db.insert(waiters).values({ tenantId: session.tenantId, name, phone, passwordHash }).returning({ id: waiters.id });
      return success({ id: row.id });
    } catch (error) {
      if (isUniqueViolation(error)) return failure("Já existe um garçom com este celular.");
      throw error;
    }
  });
}

export async function setWaiterActive(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = courierActiveSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const done = await db
      .update(waiters)
      .set({ isActive: parsed.data.isActive })
      .where(and(eq(waiters.id, parsed.data.id), eq(waiters.tenantId, session.tenantId)))
      .returning({ id: waiters.id });
    if (done.length === 0) return failure("Garçom não encontrado.");
    invalidateWaiterCache(session.tenantId, parsed.data.id);
    return success(null);
  });
}

/** Nova senha: derruba as sessões abertas do garçom (ele entra de novo com a senha nova). */
export async function resetWaiterPassword(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = courierPasswordSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const done = await db
      .update(waiters)
      .set({ passwordHash, tokenVersion: sql`${waiters.tokenVersion} + 1` })
      .where(and(eq(waiters.id, parsed.data.id), eq(waiters.tenantId, session.tenantId)))
      .returning({ id: waiters.id });
    if (done.length === 0) return failure("Garçom não encontrado.");
    invalidateWaiterCache(session.tenantId, parsed.data.id);
    return success(null);
  });
}

const deleteSchema = z.object({ id: z.string().uuid() });

/**
 * Exclui o cadastro. Recusa com conta aberta no nome dele ou com venda/taxa ainda sem acerto (o crédito some das
 * contas antigas, FK `set null`). Dá para desativar no lugar.
 */
export async function deleteWaiter(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = deleteSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const { id } = parsed.data;
    const [found] = await db.select({ id: waiters.id }).from(waiters).where(and(eq(waiters.id, id), eq(waiters.tenantId, session.tenantId))).limit(1);
    if (!found) return failure("Garçom não encontrado.");

    const [sessionsPending] = await db
      .select({ total: count() })
      .from(tableSessions)
      .where(
        and(
          eq(tableSessions.tenantId, session.tenantId),
          eq(tableSessions.waiterId, id),
          or(eq(tableSessions.status, "OPEN"), and(eq(tableSessions.status, "CLOSED"), isNull(tableSessions.waiterFeeSettledAt))),
        ),
      );
    const [ordersPending] = await db
      .select({ total: count() })
      .from(orders)
      .where(and(eq(orders.tenantId, session.tenantId), eq(orders.waiterId, id), ne(orders.status, "CANCELED"), isNull(orders.waiterSettledAt)));
    if ((sessionsPending?.total ?? 0) > 0 || (ordersPending?.total ?? 0) > 0) {
      return failure("Este garçom tem conta aberta ou venda ainda sem acerto. Faça o acerto em Garçons antes de excluir (ou apenas desative o acesso).");
    }

    await db.delete(waiters).where(and(eq(waiters.id, id), eq(waiters.tenantId, session.tenantId)));
    invalidateWaiterCache(session.tenantId, id);
    return success(null);
  });
}
