import { and, count, desc, eq, gt, inArray, isNull, max, ne, or, sql, sum, type SQL } from "drizzle-orm";

import {
  buildCustomerMetrics,
  COUNTED_ORDER_STATUSES,
  CUSTOMERS_PAGE_SIZE,
  clampPage,
  escapeLike,
  parseCustomerSearch,
  type CustomerMetrics,
  type OrderAggregate,
} from "@/core/customers/metrics";
import { SALON_CUSTOMER_PHONE } from "@/core/tables/salon-customer";
import { db } from "@/infra/db";
import { customers, milesLedger, orders } from "@/infra/db/schema";

export type AdminCustomerRow = CustomerMetrics & {
  id: string;
  name: string;
  phone: string;
  internalNote: string | null;
  isBlocked: boolean;
  createdAt: string;
};

export type AdminCustomersPage = { rows: AdminCustomerRow[]; total: number; page: number; pageSize: number; query: string };

/**
 * Lista paginada de clientes. Três consultas curtas: (1) a página de clientes (busca + total), (2) agregado de
 * pedidos só dos ids da página, (3) saldo de milhas só dos ids da página. Nada é carregado "por cliente".
 */
export async function loadAdminCustomers(tenantId: string, rawQuery: string, rawPage: unknown): Promise<AdminCustomersPage> {
  const search = parseCustomerSearch(rawQuery);

  // O "Cliente do salão" (pedidos de mesa) é técnico: não aparece na lista de clientes.
  const conditions: SQL[] = [eq(customers.tenantId, tenantId), ne(customers.phone, SALON_CUSTOMER_PHONE)];
  if (search.text || search.digits) {
    const matches: SQL[] = [];
    if (search.text) matches.push(sql`${customers.name} ilike ${`%${escapeLike(search.text)}%`}`);
    if (search.digits) matches.push(sql`${customers.phone} like ${`%${escapeLike(search.digits)}%`}`);
    conditions.push(or(...matches) as SQL);
  }
  const where = and(...conditions);

  const [{ total }] = await db.select({ total: count() }).from(customers).where(where);
  const page = clampPage(rawPage, total);

  const list = await db
    .select({
      id: customers.id,
      name: customers.name,
      phone: customers.phone,
      internalNote: customers.internalNote,
      isBlocked: customers.isBlocked,
      createdAt: customers.createdAt,
    })
    .from(customers)
    .where(where)
    .orderBy(desc(customers.createdAt), customers.id)
    .limit(CUSTOMERS_PAGE_SIZE)
    .offset((page - 1) * CUSTOMERS_PAGE_SIZE);

  if (list.length === 0) return { rows: [], total, page, pageSize: CUSTOMERS_PAGE_SIZE, query: search.text };

  const ids = list.map((c) => c.id);
  const now = new Date();
  const [orderRows, milesRows] = await Promise.all([
    db
      .select({
        customerId: orders.customerId,
        orders: count(),
        totalCents: sum(orders.totalCents).mapWith(Number),
        lastOrderAt: max(orders.createdAt),
      })
      .from(orders)
      .where(and(eq(orders.tenantId, tenantId), inArray(orders.customerId, ids), inArray(orders.status, [...COUNTED_ORDER_STATUSES])))
      .groupBy(orders.customerId),
    db
      .select({ customerId: milesLedger.customerId, balance: sum(milesLedger.miles).mapWith(Number) })
      .from(milesLedger)
      .where(
        and(
          eq(milesLedger.tenantId, tenantId),
          inArray(milesLedger.customerId, ids),
          /* Créditos vencidos não entram; débitos (resgates/estornos) sempre. */
          or(isNull(milesLedger.expiresAt), gt(milesLedger.expiresAt, now), sql`${milesLedger.miles} < 0`),
        ),
      )
      .groupBy(milesLedger.customerId),
  ]);

  const aggByCustomer = new Map<string, OrderAggregate>(
    orderRows.map((r) => [r.customerId, { orders: r.orders, totalCents: r.totalCents ?? 0, lastOrderAt: r.lastOrderAt }]),
  );
  const milesByCustomer = new Map(milesRows.map((r) => [r.customerId, r.balance ?? 0]));

  const rows = list.map((c) => ({
    id: c.id,
    name: c.name,
    phone: c.phone,
    internalNote: c.internalNote,
    isBlocked: c.isBlocked,
    createdAt: c.createdAt.toISOString(),
    ...buildCustomerMetrics(aggByCustomer.get(c.id), milesByCustomer.get(c.id)),
  }));
  return { rows, total, page, pageSize: CUSTOMERS_PAGE_SIZE, query: search.text };
}
