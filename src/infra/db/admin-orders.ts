import { and, desc, eq, gte, inArray, notInArray, or } from "drizzle-orm";

import type { DeliveryType, OrderStatus, PaymentMethod } from "@/core/schemas/common";

import { expireAbandonedOrders } from "@/infra/payments/expire-orders";

import { db } from "./index";
import {
  couriers,
  customers,
  orderItems,
  orders,
  type AddressSnapshot,
  type FinancialAlertType,
  type OrderItemAddonSnapshot,
  type SaiposCancelStatus,
  type SaiposSyncStatus,
  waiters,
} from "./schema";

export type AdminOrderItemView = {
  productId: string | null;
  name: string;
  quantity: number;
  totalItemCents: number;
  addons: OrderItemAddonSnapshot[];
};

export type AdminOrderView = {
  id: string;
  orderNumber: number;
  status: OrderStatus;
  deliveryType: DeliveryType;
  paymentMethod: PaymentMethod;
  changeForCents: number | null;
  subtotalCents: number;
  discountCents: number;
  deliveryFeeCents: number;
  totalCents: number;
  notes: string | null;
  documentNumber: string | null;
  cancelReason: string | null;
  financialAlertType: FinancialAlertType | null;
  saiposCancelStatus: SaiposCancelStatus;
  /** Envio ao Saipos (PENDING/SYNCED/FAILED/DISABLED) e quando a comanda saiu na impressora (nulo = ainda não). */
  saiposSyncStatus: SaiposSyncStatus;
  /** Entregador próprio que pegou a entrega (id e nome); nulo = ainda disponível. */
  courierId: string | null;
  courierName: string | null;
  /** Salão: nome da mesa (gravado no pedido) e garçom responsável; nulos fora do salão. */
  tableLabel: string | null;
  waiterName: string | null;
  /** Ocorrência registrada pelo entregador na rua (nulo = nenhuma). */
  deliveryIssue: string | null;
  printedAt: string | null;
  reconciledAt: string | null;
  reconciledBy: string | null;
  addressSnapshot: AddressSnapshot | null;
  latitude: number | null;
  longitude: number | null;
  customerName: string;
  customerPhone: string;
  /** Posição deste pedido entre os pedidos não cancelados do cliente (1 = primeiro pedido na loja). */
  customerOrderNumber: number;
  createdAt: string;
  updatedAt: string;
  items: AdminOrderItemView[];
};

/** Brasil não tem horário de verão desde 2019: America/Sao_Paulo = UTC-3 fixo. */
const STORE_UTC_OFFSET_MS = -3 * 60 * 60 * 1000;

/** Início do dia corrente (00:00) no fuso da loja, como instante UTC. */
export function startOfStoreDay(now: Date = new Date()): Date {
  const local = new Date(now.getTime() + STORE_UTC_OFFSET_MS);
  local.setUTCHours(0, 0, 0, 0);
  return new Date(local.getTime() - STORE_UTC_OFFSET_MS);
}

/** Pedidos em andamento + concluídos/cancelados hoje (para o KDS e o endpoint de polling). */
export async function loadAdminOrders(
  tenantId: string,
  options: { sweep?: boolean; ids?: string[] } = {},
): Promise<AdminOrderView[]> {
  const since = startOfStoreDay();

  /* Limpeza oportunista: pedidos online sem pagamento há mais de 30 min são cancelados.
     O polling do KDS desliga (a varredura dele já é limitada a 1 a cada 2 min). */
  if (options.sweep !== false && !options.ids) await expireAbandonedOrders({ tenantId }).catch(() => undefined);

  const rows = await db
    .select({
      order: {
        id: orders.id,
        customerId: orders.customerId,
        orderNumber: orders.orderNumber,
        status: orders.status,
        deliveryType: orders.deliveryType,
        paymentMethod: orders.paymentMethod,
        changeForCents: orders.changeForCents,
        subtotalCents: orders.subtotalCents,
        discountCents: orders.discountCents,
        deliveryFeeCents: orders.deliveryFeeCents,
        totalCents: orders.totalCents,
        notes: orders.notes,
        documentNumber: orders.documentNumber,
        cancelReason: orders.cancelReason,
        financialAlertType: orders.financialAlertType,
        saiposCancelStatus: orders.saiposCancelStatus,
        saiposSyncStatus: orders.saiposSyncStatus,
        courierId: orders.courierId,
        tableLabel: orders.tableLabel,
        deliveryIssue: orders.deliveryIssue,
        printedAt: orders.printedAt,
        reconciledAt: orders.reconciledAt,
        reconciledBy: orders.reconciledBy,
        addressSnapshot: orders.addressSnapshot,
        createdAt: orders.createdAt,
        updatedAt: orders.updatedAt,
      },
      customerName: customers.name,
      customerPhone: customers.phone,
      courierName: couriers.name,
      waiterName: waiters.name,
    })
    .from(orders)
    .innerJoin(customers, eq(customers.id, orders.customerId))
    .leftJoin(couriers, eq(couriers.id, orders.courierId))
    .leftJoin(waiters, eq(waiters.id, orders.waiterId))
    .where(
      options.ids
        ? and(eq(orders.tenantId, tenantId), inArray(orders.id, options.ids))
        : and(
            eq(orders.tenantId, tenantId),
            or(
              notInArray(orders.status, ["DELIVERED", "CANCELED"]),
              gte(orders.updatedAt, since),
              // Pendências de conciliação no Saipos continuam visíveis até o dono confirmar o ajuste.
              eq(orders.saiposCancelStatus, "MANUAL_ACTION_REQUIRED"),
            ),
          ),
    )
    .orderBy(desc(orders.createdAt))
    .limit(300);

  if (rows.length === 0) return [];

  const itemRows = await db
    .select({
      orderId: orderItems.orderId,
      productId: orderItems.productId,
      productNameSnapshot: orderItems.productNameSnapshot,
      quantity: orderItems.quantity,
      totalItemCents: orderItems.totalItemCents,
      addonsSnapshot: orderItems.addonsSnapshot,
    })
    .from(orderItems)
    .where(
      and(
        eq(orderItems.tenantId, tenantId),
        inArray(
          orderItems.orderId,
          rows.map((r) => r.order.id),
        ),
      ),
    );

  const itemsByOrder = new Map<string, AdminOrderItemView[]>();
  for (const item of itemRows) {
    const list = itemsByOrder.get(item.orderId) ?? [];
    list.push({
      productId: item.productId,
      name: item.productNameSnapshot,
      quantity: item.quantity,
      totalItemCents: item.totalItemCents,
      addons: item.addonsSnapshot,
    });
    itemsByOrder.set(item.orderId, list);
  }

  /* Recorrência: posição de cada pedido na história (não cancelada) do cliente. */
  const history = await db
    .select({ customerId: orders.customerId, createdAt: orders.createdAt })
    .from(orders)
    .where(
      and(
        eq(orders.tenantId, tenantId),
        inArray(orders.customerId, [...new Set(rows.map((r) => r.order.customerId))]),
        notInArray(orders.status, ["CANCELED"]),
      ),
    );
  const historyByCustomer = new Map<string, number[]>();
  for (const h of history) {
    const times = historyByCustomer.get(h.customerId) ?? [];
    times.push(h.createdAt.getTime());
    historyByCustomer.set(h.customerId, times);
  }
  const orderNumberOf = (customerId: string, createdAt: Date) =>
    Math.max(1, (historyByCustomer.get(customerId) ?? []).filter((t) => t <= createdAt.getTime()).length);

  return rows.map(({ order: o, customerName, customerPhone, courierName, waiterName }) => ({
    tableLabel: o.tableLabel,
    waiterName: waiterName ?? null,
    customerOrderNumber: orderNumberOf(o.customerId, o.createdAt),
    id: o.id,
    orderNumber: o.orderNumber,
    status: o.status,
    deliveryType: o.deliveryType,
    paymentMethod: o.paymentMethod,
    changeForCents: o.changeForCents,
    subtotalCents: o.subtotalCents,
    discountCents: o.discountCents,
    deliveryFeeCents: o.deliveryFeeCents,
    totalCents: o.totalCents,
    notes: o.notes,
    documentNumber: o.documentNumber,
    cancelReason: o.cancelReason,
    financialAlertType: o.financialAlertType,
    saiposCancelStatus: o.saiposCancelStatus,
    saiposSyncStatus: o.saiposSyncStatus,
    courierId: o.courierId,
    courierName: courierName ?? null,
    deliveryIssue: o.deliveryIssue,
    printedAt: o.printedAt?.toISOString() ?? null,
    reconciledAt: o.reconciledAt?.toISOString() ?? null,
    reconciledBy: o.reconciledBy,
    addressSnapshot: o.addressSnapshot,
    latitude: o.addressSnapshot?.latitude ?? null,
    longitude: o.addressSnapshot?.longitude ?? null,
    customerName,
    customerPhone,
    createdAt: o.createdAt.toISOString(),
    updatedAt: o.updatedAt.toISOString(),
    items: itemsByOrder.get(o.id) ?? [],
  }));
}
