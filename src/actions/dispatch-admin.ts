"use server";

import { and, eq, inArray } from "drizzle-orm";
import { after } from "next/server";
import { z } from "zod";

import { getActiveAdminSession } from "@/infra/auth/active-session";
import { isOperationalRole, type AdminSession } from "@/infra/auth/session";
import { db } from "@/infra/db";
import { loadAdminOrders } from "@/infra/db/admin-orders";
import type { SettlementBatch } from "@/core/courier/settlement-history";
import { loadAdminCourierSettlements, loadSettlementHistory, settleCourierOrders, type AdminCourierSettlement } from "@/infra/db/courier-settlement";
import { couriers, orders } from "@/infra/db/schema";
import { notifyCouriersNewDelivery } from "@/infra/push/courier-push";
import { ticketNeighborhood } from "@/lib/order-ticket-format";

import { failure, fromZod, success, type ActionResult } from "./result";

/* Despacho (atribuir entregas a um entregador) e acerto de entregadores. Fora de admin.ts, que já é grande demais. */

async function guard<T>(owner: boolean, fn: (session: AdminSession) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const session = await getActiveAdminSession();
  if (!session || !isOperationalRole(session.role)) return failure("Sessão expirada. Faça login novamente.");
  if (owner && session.role !== "OWNER") return failure("Sem permissão para esta ação.");
  return fn(session);
}

export type DispatchOrder = {
  id: string;
  orderNumber: number;
  neighborhood: string | null;
  customerName: string;
  courierId: string | null;
  courierName: string | null;
  issue: string | null;
  paymentLabel: string;
};

export type DispatchData = {
  orders: DispatchOrder[];
  couriers: { id: string; name: string; isOnline: boolean }[];
};

/** Acerto de cada entregador ativo (só o dono). Lido só quando a tela Entregadores é aberta. */
export async function getCourierSettlements(): Promise<AdminCourierSettlement[] | null> {
  const session = await getActiveAdminSession();
  if (!session || session.role !== "OWNER") return null;
  return loadAdminCourierSettlements(session.tenantId);
}

/** Entregas prontas (aguardando entregador ou com um) + entregadores ativos. Lida só quando a tela é aberta. */
export async function getDispatchData(): Promise<DispatchData | null> {
  const session = await getActiveAdminSession();
  if (!session || !isOperationalRole(session.role)) return null;
  const tenantId = session.tenantId;

  const list = await db
    .select({ id: couriers.id, name: couriers.name, isOnline: couriers.isOnline })
    .from(couriers)
    .where(and(eq(couriers.tenantId, tenantId), eq(couriers.isActive, true)));
  const readyIds = await db
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.tenantId, tenantId), eq(orders.deliveryType, "DELIVERY"), eq(orders.status, "OUT_FOR_DELIVERY")))
    .limit(60);
  const ready = readyIds.length > 0 ? await loadAdminOrders(tenantId, { ids: readyIds.map((r) => r.id) }) : [];
  return {
    couriers: list,
    orders: ready.map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      neighborhood: o.addressSnapshot ? ticketNeighborhood(o.addressSnapshot) : null,
      customerName: o.customerName,
      courierId: o.courierId,
      courierName: o.courierName,
      issue: o.deliveryIssue,
      paymentLabel: o.paymentMethod === "CASH" ? "Dinheiro" : o.paymentMethod === "CARD_ON_DELIVERY" ? "Maquininha" : "Pago online",
    })),
  };
}

const assignSchema = z.object({ courierId: z.string().uuid().nullable(), orderIds: z.array(z.string().uuid()).min(1).max(20) });

/** Atribui 1 ou mais entregas prontas a um entregador ativo (a saída em lote); `courierId: null` tira o dono. */
export async function assignOrdersToCourier(input: unknown): Promise<ActionResult<{ count: number }>> {
  const parsed = assignSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  return guard(false, async (session) => {
    const { courierId, orderIds } = parsed.data;
    if (courierId) {
      const [c] = await db
        .select({ id: couriers.id })
        .from(couriers)
        .where(and(eq(couriers.id, courierId), eq(couriers.tenantId, session.tenantId), eq(couriers.isActive, true)))
        .limit(1);
      if (!c) return failure("Entregador não encontrado ou desativado.");
    }
    const done = await db
      .update(orders)
      .set({ courierId, courierClaimedAt: courierId ? new Date() : null, deliveryIssue: null, deliveryIssueAt: null, updatedAt: new Date() })
      .where(
        and(
          eq(orders.tenantId, session.tenantId),
          inArray(orders.id, orderIds),
          eq(orders.deliveryType, "DELIVERY"),
          eq(orders.status, "OUT_FOR_DELIVERY"),
        ),
      )
      .returning({ id: orders.id });
    if (courierId) for (const o of done) after(() => notifyCouriersNewDelivery(o.id));
    return done.length > 0 ? success({ count: done.length }) : failure("Nenhuma entrega estava pronta para atribuir. Atualize a tela.");
  });
}

/** Acerto: marca como pagas/acertadas todas as entregas concluídas pendentes do entregador. */
export async function settleCourier(input: unknown): Promise<ActionResult<{ count: number }>> {
  const parsed = z.object({ courierId: z.string().uuid() }).safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  return guard(true, async (session) => success({ count: await settleCourierOrders(session.tenantId, parsed.data.courierId) }));
}

/** Histórico de acertos já realizados (só dono; lido apenas quando a seção é expandida). */
export async function getSettlementHistory(): Promise<ActionResult<SettlementBatch[]>> {
  return guard(true, async (session) => success(await loadSettlementHistory(session.tenantId)));
}
