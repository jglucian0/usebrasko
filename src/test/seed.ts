/**
 * Semeadores para os testes de integração (banco real em memória). Só os campos obrigatórios do schema.
 */
import { and, eq } from "drizzle-orm";

import {
  addonGroups,
  addons,
  categories,
  chartOfAccounts,
  customers,
  ingredients,
  orderItems,
  orders,
  payments,
  products,
  tenants,
  productRecipes,
} from "@/infra/db/schema";
import type { TestDb } from "./pg-harness";

let seq = 0;
const next = () => ++seq;

export async function seedTenant(db: TestDb): Promise<string> {
  const n = next();
  const [t] = await db
    .insert(tenants)
    .values({ name: "Loja " + n, slug: "loja-" + n, openingHours: {} as never })
    .returning({ id: tenants.id });
  return t.id;
}

/** Plano de contas padrão (a mesma semeadura do app) e o id da conta pelo código. */
export async function accountId(db: TestDb, tenantId: string, code: string): Promise<string> {
  const { seedDefaultChartOfAccounts } = await import("@/infra/finance/ledger");
  await seedDefaultChartOfAccounts(tenantId);
  const [a] = await db
    .select({ id: chartOfAccounts.id })
    .from(chartOfAccounts)
    .where(and(eq(chartOfAccounts.tenantId, tenantId), eq(chartOfAccounts.code, code)));
  return a.id;
}

export async function seedIngredient(
  db: TestDb,
  tenantId: string,
  opts: { name: string; baseUnit?: "G" | "ML" | "UN"; stock?: number; avgCostMicro?: number },
): Promise<string> {
  const [row] = await db
    .insert(ingredients)
    .values({
      tenantId,
      name: opts.name,
      baseUnit: opts.baseUnit ?? "G",
      currentStockBaseQty: opts.stock ?? 0,
      averageCostMicro: opts.avgCostMicro ?? 0,
      accountId: await accountId(db, tenantId, "3.01"),
    })
    .returning({ id: ingredients.id });
  return row.id;
}

export async function ingredientState(db: TestDb, id: string) {
  const [r] = await db.select().from(ingredients).where(eq(ingredients.id, id));
  return { stock: r.currentStockBaseQty, avg: r.averageCostMicro };
}

export async function seedProduct(db: TestDb, tenantId: string, name: string, priceCents = 3000): Promise<string> {
  const [cat] = await db.insert(categories).values({ tenantId, name: "Cat " + next() }).returning({ id: categories.id });
  const [p] = await db.insert(products).values({ tenantId, categoryId: cat.id, name, priceCents }).returning({ id: products.id });
  return p.id;
}

export async function seedAddon(db: TestDb, tenantId: string, productId: string, name: string): Promise<string> {
  const [g] = await db.insert(addonGroups).values({ tenantId, productId, name: "Grupo " + next() }).returning({ id: addonGroups.id });
  const [a] = await db.insert(addons).values({ tenantId, addonGroupId: g.id, name }).returning({ id: addons.id });
  return a.id;
}

export async function seedRecipe(
  db: TestDb,
  tenantId: string,
  target: { productId?: string; addonId?: string },
  lines: { ingredientId?: string; componentProductId?: string; netQty: number; wasteFactor?: string }[],
) {
  await db.insert(productRecipes).values(
    lines.map((l) => ({
      tenantId,
      productId: target.productId ?? null,
      addonId: target.addonId ?? null,
      ingredientId: l.ingredientId ?? null,
      componentProductId: l.componentProductId ?? null,
      netQtyBaseUnit: l.netQty,
      wasteFactor: l.wasteFactor ?? "1.000",
    })),
  );
}

export async function seedOrder(
  db: TestDb,
  tenantId: string,
  opts: {
    status?: "AWAITING_PAYMENT" | "RECEIVED" | "PREPARING" | "OUT_FOR_DELIVERY" | "READY_FOR_PICKUP" | "DELIVERED" | "CANCELED";
    items: { productId: string; quantity: number; unitPriceCents?: number; addons?: { addonId: string; quantity: number }[] }[];
    deliveryFeeCents?: number;
    paymentMethod?: "PIX" | "CREDIT_CARD" | "CARD_ON_DELIVERY" | "CASH";
  },
): Promise<{ id: string; orderNumber: number }> {
  const [c] = await db.insert(customers).values({ tenantId, name: "Cliente", phone: "44999990000" + (next() % 10) }).returning({ id: customers.id });
  const subtotal = opts.items.reduce((s, i) => s + (i.unitPriceCents ?? 3000) * i.quantity, 0);
  const orderNumber = next();
  const [o] = await db
    .insert(orders)
    .values({
      tenantId,
      customerId: c.id,
      orderNumber,
      status: opts.status ?? "RECEIVED",
      deliveryType: "PICKUP",
      paymentMethod: opts.paymentMethod ?? "PIX",
      subtotalCents: subtotal,
      deliveryFeeCents: opts.deliveryFeeCents ?? 0,
      totalCents: subtotal + (opts.deliveryFeeCents ?? 0),
    })
    .returning({ id: orders.id });
  await db.insert(orderItems).values(
    opts.items.map((i) => ({
      tenantId,
      orderId: o.id,
      productId: i.productId,
      productNameSnapshot: "Item",
      unitPriceCentsSnapshot: i.unitPriceCents ?? 3000,
      quantity: i.quantity,
      addonsSnapshot: (i.addons ?? []).map((a) => ({ addon_id: a.addonId, quantity: a.quantity })) as never,
      totalItemCents: (i.unitPriceCents ?? 3000) * i.quantity,
    })),
  );
  return { id: o.id, orderNumber };
}

export async function seedPayment(db: TestDb, orderId: string, amountCents: number, status: "CONFIRMED" | "RECEIVED" = "RECEIVED", providerFeeCents: number | null = null) {
  await db.insert(payments).values({
    orderId,
    providerPaymentId: "pay_" + next(),
    providerCustomerId: "cus_1",
    method: "PIX",
    amountCents,
    status,
    providerFeeCents,
    paidAt: new Date(),
  });
}
