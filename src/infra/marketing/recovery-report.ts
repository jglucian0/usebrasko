import { and, eq, gte, inArray, like, notInArray, sql } from "drizzle-orm";

import { db } from "@/infra/db";
import { customers, marketingSends, orders, whatsappFollowups, whatsappMessages } from "@/infra/db/schema";
import { attributeCartRecoveries } from "@/core/marketing/recovery";
import { customerPhoneVariants } from "@/infra/whatsapp/shared";

const DAY_MS = 24 * 60 * 60 * 1000;

export type RecoveryReport = {
  days: number;
  /** Convites a quem puxou conversa e não pediu (texto livre). */
  chatInvites: number;
  /** Lembretes de carrinho abandonado enviados (cliente abriu o checkout e não finalizou). */
  cartInvites: number;
  /** Pedidos feitos até 24 h depois de um lembrete de carrinho (por cliente) e o valor deles. */
  cartRecovered: number;
  cartRecoveredCents: number;
  /** Lembretes de PIX/cartão pendente e quantos acabaram pagos. */
  paymentReminders: number;
  paymentRecovered: number;
  paymentRecoveredCents: number;
  /** Campanha de resgate (cupom pessoal): enviados e pedidos que usaram o cupom. */
  winbackSent: number;
  winbackOrders: number;
  winbackCents: number;
};

/** Liga cada mensagem ao cliente (por telefone) e devolve os pedidos reais feitos depois dela, dentro da janela. */
export async function ordersAfterMessages(tenantId: string, since: Date, reminders: { phone: string; sentAt: Date | null }[], windowMs?: number) {
  const sent = reminders.filter((r): r is { phone: string; sentAt: Date } => r.sentAt !== null);
  if (sent.length === 0) return [];
  const variantsByPhone = new Map(sent.map((r) => [r.phone, customerPhoneVariants(r.phone)]));
  const allVariants = [...new Set([...variantsByPhone.values()].flat())];
  if (allVariants.length === 0) return [];
  const people = await db
    .select({ id: customers.id, phone: customers.phone })
    .from(customers)
    .where(and(eq(customers.tenantId, tenantId), inArray(customers.phone, allVariants)));
  const idByVariant = new Map(people.map((p) => [p.phone, p.id]));
  const customerReminders = sent.flatMap((r) => {
    const customerId = (variantsByPhone.get(r.phone) ?? []).map((v) => idByVariant.get(v)).find((id): id is string => !!id);
    return customerId ? [{ customerId, sentAt: r.sentAt }] : [];
  });
  if (customerReminders.length === 0) return [];
  const rows = await db
    .select({ id: orders.id, customerId: orders.customerId, createdAt: orders.createdAt, totalCents: orders.totalCents })
    .from(orders)
    .where(
      and(
        eq(orders.tenantId, tenantId),
        inArray(orders.customerId, [...new Set(customerReminders.map((r) => r.customerId))]),
        gte(orders.createdAt, since),
        notInArray(orders.status, ["AWAITING_PAYMENT", "CANCELED"]),
      ),
    );
  return attributeCartRecoveries(
    customerReminders,
    rows.flatMap((o) => (o.customerId ? [{ id: o.id, customerId: o.customerId, createdAt: o.createdAt, totalCents: o.totalCents }] : [])),
    windowMs,
  );
}

/** Resultado da recuperação nos últimos `days` dias (tudo medido por pedidos reais, sem estimativa). */
export async function getRecoveryReport(tenantId: string, days = 30): Promise<RecoveryReport> {
  const since = new Date(Date.now() - days * DAY_MS);

  const [chat] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(whatsappFollowups)
    .where(
      and(
        eq(whatsappFollowups.tenantId, tenantId),
        eq(whatsappFollowups.kind, "ABANDONED_CHAT"),
        eq(whatsappFollowups.status, "SENT"),
        gte(whatsappFollowups.sentAt, since),
      ),
    );

  const cartReminders = await db
    .select({ phone: whatsappFollowups.phone, sentAt: whatsappFollowups.sentAt })
    .from(whatsappFollowups)
    .where(
      and(
        eq(whatsappFollowups.tenantId, tenantId),
        eq(whatsappFollowups.kind, "ABANDONED_CART"),
        eq(whatsappFollowups.status, "SENT"),
        gte(whatsappFollowups.sentAt, since),
      ),
    );
  const cartRecovery = await ordersAfterMessages(tenantId, since, cartReminders);

  const reminders = await db
    .select({ wamid: whatsappMessages.wamid })
    .from(whatsappMessages)
    .where(and(eq(whatsappMessages.tenantId, tenantId), like(whatsappMessages.wamid, "recovery-pay:%"), gte(whatsappMessages.createdAt, since)));
  const orderIds = reminders.map((r) => (r.wamid ?? "").slice("recovery-pay:".length)).filter(Boolean);
  const recovered = orderIds.length
    ? await db
        .select({ total: orders.totalCents })
        .from(orders)
        .where(
          and(
            eq(orders.tenantId, tenantId),
            inArray(orders.id, orderIds),
            notInArray(orders.status, ["AWAITING_PAYMENT", "CANCELED"]),
          ),
        )
    : [];

  const sends = await db
    .select({ couponId: marketingSends.couponId })
    .from(marketingSends)
    .where(
      and(eq(marketingSends.tenantId, tenantId), eq(marketingSends.status, "SENT"), gte(marketingSends.createdAt, since)),
    );
  const couponIds = sends.map((s) => s.couponId).filter((id): id is string => !!id);
  const winbackOrders = couponIds.length
    ? await db
        .select({ total: orders.totalCents })
        .from(orders)
        .where(
          and(
            eq(orders.tenantId, tenantId),
            inArray(orders.couponId, couponIds),
            notInArray(orders.status, ["AWAITING_PAYMENT", "CANCELED"]),
          ),
        )
    : [];

  return {
    days,
    chatInvites: chat?.n ?? 0,
    cartInvites: cartReminders.length,
    cartRecovered: cartRecovery.length,
    cartRecoveredCents: cartRecovery.reduce((s, r) => s + r.totalCents, 0),
    paymentReminders: orderIds.length,
    paymentRecovered: recovered.length,
    paymentRecoveredCents: recovered.reduce((s, r) => s + r.total, 0),
    winbackSent: sends.length,
    winbackOrders: winbackOrders.length,
    winbackCents: winbackOrders.reduce((s, r) => s + r.total, 0),
  };
}
