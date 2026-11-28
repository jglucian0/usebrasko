"use server";

import bcrypt from "bcryptjs";
import { and, asc, count, eq, gte, isNotNull, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";

import { courierActiveSchema, courierInputSchema, courierPasswordSchema } from "@/core/schemas/admin";
import { getActiveAdminSession } from "@/infra/auth/active-session";
import type { AdminSession } from "@/infra/auth/session";
import { invalidateCourierCache } from "@/infra/auth/courier-session";
import { db } from "@/infra/db";
import { startOfStoreDay } from "@/infra/db/admin-orders";
import { couriers, orders } from "@/infra/db/schema";

import { failure, fromZod, success, type ActionResult } from "./result";

/* Gestão dos entregadores próprios (somente OWNER). Fica fora de admin.ts, que já é grande demais para o compilador. */

async function guardOwner<T>(fn: (session: AdminSession) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const session = await getActiveAdminSession();
  if (!session) return failure("Sessão expirada. Faça login novamente.");
  if (session.role !== "OWNER") return failure("Sem permissão para esta ação.");
  return fn(session);
}

export type AdminCourier = {
  id: string;
  name: string;
  phone: string;
  isActive: boolean;
  createdAt: string;
  /** Entregas concluídas hoje. */
  deliveredToday: number;
};

export async function getAdminCouriers(): Promise<AdminCourier[]> {
  const session = await getActiveAdminSession();
  if (!session || session.role !== "OWNER") return [];
  const rows = await db
    .select({ id: couriers.id, name: couriers.name, phone: couriers.phone, isActive: couriers.isActive, createdAt: couriers.createdAt })
    .from(couriers)
    .where(eq(couriers.tenantId, session.tenantId))
    .orderBy(asc(couriers.createdAt));
  if (rows.length === 0) return [];

  const delivered = await db
    .select({ courierId: orders.courierId })
    .from(orders)
    .where(and(eq(orders.tenantId, session.tenantId), eq(orders.status, "DELIVERED"), isNotNull(orders.courierId), gte(orders.updatedAt, startOfStoreDay())));
  const byCourier = new Map<string, number>();
  for (const d of delivered) if (d.courierId) byCourier.set(d.courierId, (byCourier.get(d.courierId) ?? 0) + 1);

  return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString(), deliveredToday: byCourier.get(r.id) ?? 0 }));
}

export async function createCourier(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardOwner(async (session) => {
    const parsed = courierInputSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const { name, phone, password } = parsed.data;
    const passwordHash = await bcrypt.hash(password, 10);
    try {
      const [row] = await db.insert(couriers).values({ tenantId: session.tenantId, name, phone, passwordHash }).returning({ id: couriers.id });
      return success({ id: row.id });
    } catch (error) {
      const e = error as { code?: string; cause?: { code?: string } };
      if (e.code === "23505" || e.cause?.code === "23505") return failure("Já existe um entregador com este celular.");
      throw error;
    }
  });
}

export async function setCourierActive(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = courierActiveSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const done = await db
      .update(couriers)
      .set({ isActive: parsed.data.isActive })
      .where(and(eq(couriers.id, parsed.data.id), eq(couriers.tenantId, session.tenantId)))
      .returning({ id: couriers.id });
    if (done.length === 0) return failure("Entregador não encontrado.");
    invalidateCourierCache(session.tenantId, parsed.data.id);
    return success(null);
  });
}

/** Nova senha: derruba as sessões abertas do entregador (ele entra de novo com a senha nova). */
export async function resetCourierPassword(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = courierPasswordSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const done = await db
      .update(couriers)
      .set({ passwordHash, tokenVersion: sql`${couriers.tokenVersion} + 1` })
      .where(and(eq(couriers.id, parsed.data.id), eq(couriers.tenantId, session.tenantId)))
      .returning({ id: couriers.id });
    if (done.length === 0) return failure("Entregador não encontrado.");
    invalidateCourierCache(session.tenantId, parsed.data.id);
    return success(null);
  });
}

const deleteSchema = z.object({ id: z.string().uuid() });

/**
 * Exclui o cadastro. Recusa com entrega na mão dele ou entrega concluída ainda sem acerto: o vínculo some das
 * entregas antigas (FK `set null`), então o acerto precisa estar fechado antes. Dá para desativar no lugar.
 */
export async function deleteCourier(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = deleteSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const { id } = parsed.data;
    const [found] = await db.select({ id: couriers.id }).from(couriers).where(and(eq(couriers.id, id), eq(couriers.tenantId, session.tenantId))).limit(1);
    if (!found) return failure("Entregador não encontrado.");

    const [pending] = await db
      .select({ total: count() })
      .from(orders)
      .where(
        and(
          eq(orders.tenantId, session.tenantId),
          eq(orders.courierId, id),
          or(eq(orders.status, "OUT_FOR_DELIVERY"), and(eq(orders.status, "DELIVERED"), isNull(orders.courierSettledAt))),
        ),
      );
    if ((pending?.total ?? 0) > 0) {
      return failure("Este entregador tem entrega em andamento ou ainda sem acerto. Conclua o acerto em Despacho antes de excluir (ou apenas desative o acesso).");
    }

    await db.delete(couriers).where(and(eq(couriers.id, id), eq(couriers.tenantId, session.tenantId)));
    invalidateCourierCache(session.tenantId, id);
    return success(null);
  });
}
