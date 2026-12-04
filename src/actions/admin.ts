"use server";

import { knowledgeSchema, type KnowledgeEntry } from "@/core/store/bot-knowledge";
import { syncOrderBooks } from "@/infra/finance/order-books";
import { notifyCouriersNewDelivery } from "@/infra/push/courier-push";
import { botMessagesSchema, type BotMessages } from "@/core/store/bot-messages";
import { DEFAULT_PRINT_SETTINGS, printSettingsSchema, type PrintSettings } from "@/core/store/print-settings";
import { getAgentStatus, getPrintJob, queueTestPrint, rotateAgentKey, type AgentStatus } from "@/infra/printing/agent";
import { maskPhone } from "@/infra/security/mask";
import bcrypt from "bcryptjs";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, max, notInArray } from "drizzle-orm";

import { normalizeInstagramHandle } from "@/core/storefront/hero";
import { checkStoreLogo } from "@/core/admin/store-logo";
import { verifyMediaImage } from "@/infra/storage/verify-image";
import { isAdminEmailTaken } from "@/infra/auth/admin-lookup";
import { invalidateAdminActiveCache } from "@/infra/auth/active-session";
import { CACHE_TAGS, revalidateStoreCache } from "@/lib/cache/cache-tags";
import { after } from "next/server";
import { z } from "zod";

import { notifyOutForDelivery, notifyReadyForPickup } from "@/infra/whatsapp/notifications";
import { sendOrderToSaipos } from "@/lib/saipos";

import {
  advanceOrderSchema,
  cancelOrderSchema,
  couponInputSchema,
  deliveryRulesSchema,
  deliveryZoneInputSchema,
  manualOrderSchema,
  quickEditProductSchema,
  setCouponActiveSchema,
  setOpenOverrideSchema,
  setTeamMemberActiveSchema,
  storeSettingsSchema,
  teamMemberInputSchema,
} from "@/core/schemas/admin";
import type { OrderStatus } from "@/core/schemas/common";
import {
  addonGroupInputSchema,
  addonInputSchema,
  categoryInputSchema,
  productInputSchema,
  reorderProductsSchema,
  toggleAvailabilitySchema,
  type CatalogDeliveryZone,
} from "@/core/schemas/product";
import { isOnlinePaymentMethod, uuidSchema } from "@/core/schemas/common";
import type { MarketingConfig } from "@/core/marketing/campaign";
import { loadCustomerProfiles } from "@/infra/marketing/profile";
import type { MilesConfig } from "@/core/miles/ledger";
import { creditOrderMiles, loadMilesConfig, reverseOrderMiles } from "@/infra/miles/miles";
import { loadMarketingConfig } from "@/infra/marketing/settings";
import { cancelBlockedReason } from "@/core/orders/cancel-policy";
import { cancelPendingCharges } from "@/infra/payments/asaas";
import { calculateCart } from "@/core/cart/calculate-cart";
import { canCancel, getNextStatus } from "@/core/orders/state-machine";
import { getStoreStatus, nextStatusChange, type StoreStatusReason } from "@/core/store/opening-hours";
import { getActiveAdminSession as getAdminSession } from "@/infra/auth/active-session";
import type { AdminSession } from "@/infra/auth/session";
import { db } from "@/infra/db";
import {
  loadCatalog,
  loadDeliveryZones,
  type CatalogCategoryWithStatus,
} from "@/infra/db/queries";
import { loadStoreSettings } from "@/infra/db/store-settings";
import {
  addonGroups,
  addons,
  adminUsers,
  categories,
  coupons,
  customers,
  deliveryZones,
  marketingSends,
  marketingSettings,
  milesLedger,
  milesMissions,
  milesRewards,
  milesSettings,
  orderItems,
  orderTimelineEvents,
  orders,
  paymentEvents,
  payments,
  products,
  storeSettings,
  tenants,
  type AdminRole,
  type DeliveryRules,
  type OpeningHours,
  type OrderTimelineEventType,
} from "@/infra/db/schema";
import { recordTimelineEvent } from "@/infra/db/timeline";

import { failure, fromZod, success, type ActionResult } from "./result";
import { ownerPhoneTakenByOtherTenant } from "@/infra/receipts/platform-intake";
import { isTenantSuspended, SUSPENDED_ORDER_ERROR } from "@/infra/tenant/suspension";
import { checkProductImage } from "@/core/admin/avatar";

/* ------------------------------------------------------------------ */
/* Infra interna                                                       */
/* ------------------------------------------------------------------ */

const idInputSchema = z.object({ id: uuidSchema });

async function guard<T>(fn: (session: AdminSession) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const session = await getAdminSession();
  if (!session) return failure("Sessão expirada. Faça login novamente.");
  return fn(session);
}

/** Ações de catálogo/configuração: somente o proprietário (a cozinha opera pedidos). */
async function guardOwner<T>(fn: (session: AdminSession) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const session = await getAdminSession();
  if (!session) return failure("Sessão expirada. Faça login novamente.");
  if (session.role !== "OWNER") return failure("Sem permissão para esta ação.");
  return fn(session);
}

async function requireSession(): Promise<AdminSession> {
  const session = await getAdminSession();
  if (!session) throw new Error("UNAUTHORIZED");
  return session;
}

/* ------------------------------------------------------------------ */
/* Leituras do painel                                                  */
/* ------------------------------------------------------------------ */

export async function getAdminMenu(): Promise<CatalogCategoryWithStatus[]> {
  const session = await requireSession();
  return loadCatalog(session.tenantId, { includeInactiveCategories: true });
}

export type AdminStoreSettings = {
  name: string;
  slug: string;
  phoneWhatsapp: string | null;
  address: string | null;
  hasPhysicalAddress: boolean;
  /** Interno (só o proprietário recebe este campo). */
  ownerPhone: string | null;
  logoUrl: string | null;
  instagramHandle: string | null;
  primaryColor: string;
  minOrderCents: number;
  autoAcceptOrders: boolean;
  estimatedDeliveryMinutes: number;
  openingHours: OpeningHours;
};

export type AdminStoreStatus = {
  isOpen: boolean;
  reason: StoreStatusReason;
  /** Há um override manual ativo (aberta/fechada à força)? */
  hasOverride: boolean;
  /**
   * Próximo instante (ISO) em que a loja abre ou fecha SOZINHA pelo horário. O painel agenda uma única consulta para
   * essa hora e vira "Aberta"/"Fechada" na hora certa, sem ficar consultando o servidor enquanto está parado.
   * Nulo com override manual (nada muda sozinho) ou horário que nunca muda.
   */
  nextChangeAt: string | null;
};

/** Status efetivo da loja, para o switch do cabeçalho. */
export async function getAdminStoreStatus(): Promise<AdminStoreStatus | null> {
  const session = await getAdminSession();
  if (!session) return null;
  const settings = await loadStoreSettings(session.tenantId);
  if (!settings) return null;
  const status = getStoreStatus({
    openingHours: settings.openingHours,
    isOpenOverride: settings.isOpenOverride,
  });
  const hasOverride = settings.isOpenOverride !== null;
  const next = hasOverride ? null : nextStatusChange(settings.openingHours);
  return { ...status, hasOverride, nextChangeAt: next ? next.toISOString() : null };
}

export async function getAdminStoreSettings(): Promise<AdminStoreSettings | null> {
  const session = await requireSession();
  const [tenant] = await db
    .select({
      name: tenants.name,
      slug: tenants.slug,
      phoneWhatsapp: tenants.phoneWhatsapp,
      logoUrl: tenants.logoUrl,
      instagramHandle: tenants.instagramHandle,
      primaryColor: tenants.primaryColor,
      minOrderCents: tenants.minOrderCents,
    })
    .from(tenants)
    .where(eq(tenants.id, session.tenantId))
    .limit(1);
  if (!tenant) return null;
  const settings = await loadStoreSettings(session.tenantId);
  if (!settings) return null;
  return {
    ...tenant,
    address: settings.address,
    hasPhysicalAddress: settings.hasPhysicalAddress,
    ownerPhone: session.role === "OWNER" ? await loadOwnerPhone(session.tenantId) : null,
    autoAcceptOrders: settings.autoAcceptOrders,
    estimatedDeliveryMinutes: settings.estimatedDeliveryMinutes,
    openingHours: settings.openingHours,
  };
}

async function loadOwnerPhone(tenantId: string): Promise<string | null> {
  const [row] = await db.select({ phone: storeSettings.ownerPhone }).from(storeSettings).where(eq(storeSettings.tenantId, tenantId)).limit(1);
  return row?.phone ?? null;
}

/* ------------------------------------------------------------------ */
/* Pedidos                                                             */
/* ------------------------------------------------------------------ */

export async function advanceOrder(input: unknown): Promise<ActionResult<{ status: OrderStatus }>> {
  return guard(async (session) => {
    const parsed = advanceOrderSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);

    const [order] = await db
      .select({
        id: orders.id,
        status: orders.status,
        deliveryType: orders.deliveryType,
        paymentMethod: orders.paymentMethod,
      })
      .from(orders)
      .where(and(eq(orders.id, parsed.data.orderId), eq(orders.tenantId, session.tenantId)))
      .limit(1);

    if (!order) return failure("Pedido não encontrado.");

    /* Anti-fraude interna: pagamento online (Pix/cartão) só é confirmado pelo gateway (webhook).
       A liberação manual é exclusiva do proprietário e fica registrada em log de auditoria. */
    const manualOnlineRelease =
      order.status === "AWAITING_PAYMENT" && isOnlinePaymentMethod(order.paymentMethod);
    if (manualOnlineRelease && order.paymentMethod === "CREDIT_CARD") {
      // Cartão pode ser capturado/recusado depois: liberar à mão geraria pedido sem pagamento.
      return failure(
        "Pedidos com cartão online só são liberados pela confirmação do gateway. Para desistir, cancele o pedido.",
      );
    }
    if (manualOnlineRelease && session.role !== "OWNER") {
      return failure(
        "O pagamento online é confirmado automaticamente. Somente o proprietário pode liberar manualmente.",
      );
    }

    const next = getNextStatus(order.status, order.deliveryType);
    if (!next) return failure("Este pedido já foi finalizado.");
    if (parsed.data.toStatus && parsed.data.toStatus !== next) {
      return failure("Transição de etapa inválida. Avance o pedido uma etapa por vez.");
    }

    // Atualização condicional ao status lido: evita corrida entre dois operadores.
    const updated = await db
      .update(orders)
      .set({ status: next, updatedAt: new Date() })
      .where(
        and(
          eq(orders.id, order.id),
          eq(orders.tenantId, session.tenantId),
          eq(orders.status, order.status),
        ),
      )
      .returning({ id: orders.id });

    if (updated.length === 0) return failure("O pedido foi alterado por outra pessoa. Atualize a tela.");

    // Razão financeiro: lança a receita quando o pedido é aceito (idempotente, não bloqueia a resposta).
    after(() => syncOrderBooks(order.id));

    // Pagamento confirmado pelo operador: só agora o pedido segue para o Saipos.
    if (order.status === "AWAITING_PAYMENT") {
      after(() => sendOrderToSaipos(order.id));
    }

    if (next === "OUT_FOR_DELIVERY") {
      after(() => notifyOutForDelivery(order.id));
      after(() => notifyCouriersNewDelivery(order.id));
    }
    // Salão: o cliente está na mesa (e não tem WhatsApp cadastrado), então nada de aviso de retirada nem milhas.
    const isDineIn = order.deliveryType === "DINE_IN";
    if (next === "READY_FOR_PICKUP" && !isDineIn) {
      after(() => notifyReadyForPickup(order.id));
    }

    // Pedido entregue: garante as milhas (cobre pagamento na entrega e liberação manual; idempotente).
    if (next === "DELIVERED" && !isDineIn) {
      after(() => creditOrderMiles(order.id).catch(() => undefined));
    }

    if (manualOnlineRelease) {
      console.warn(
        "[audit] liberação manual de pedido com pagamento online",
        JSON.stringify({ orderId: order.id, adminUserId: session.userId, role: session.role, method: order.paymentMethod }),
      );
      // Trilha durável (o log da plataforma é efêmero): quem liberou e qual pedido.
      await db
        .insert(paymentEvents)
        .values({
          eventId: `manual-release:${crypto.randomUUID()}`,
          eventType: `MANUAL_RELEASE_BY_${session.role}:${session.userId}`,
          orderId: order.id,
        })
        .catch(() => console.error("[audit] falha ao gravar a trilha de liberação manual", { orderId: order.id }));
      // Evita pagamento em duplicidade: a cobrança pendente deixa de existir no Asaas.
      after(() => cancelPendingCharges(order.id).catch(() => undefined));
    }

    return success({ status: next });
  });
}

export async function cancelOrder(input: unknown): Promise<ActionResult<{ status: OrderStatus }>> {
  return guard(async (session) => {
    const parsed = cancelOrderSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);

    const [order] = await db
      .select({ id: orders.id, status: orders.status, deliveryType: orders.deliveryType })
      .from(orders)
      .where(and(eq(orders.id, parsed.data.orderId), eq(orders.tenantId, session.tenantId)))
      .limit(1);

    if (!order) return failure("Pedido não encontrado.");
    if (!canCancel(order.status, order.deliveryType)) {
      return failure("Este pedido não pode mais ser cancelado.");
    }

    const [paid] = await db
      .select({ id: payments.id })
      .from(payments)
      .where(and(eq(payments.orderId, order.id), inArray(payments.status, ["CONFIRMED", "RECEIVED"])))
      .limit(1);
    const blocked = cancelBlockedReason(session.role, !!paid);
    if (blocked) return failure(blocked);

    const updated = await db
      .update(orders)
      .set({ status: "CANCELED", cancelReason: parsed.data.reason, updatedAt: new Date() })
      .where(
        and(
          eq(orders.id, order.id),
          eq(orders.tenantId, session.tenantId),
          eq(orders.status, order.status),
        ),
      )
      .returning({ id: orders.id });

    if (updated.length === 0) return failure("O pedido foi alterado por outra pessoa. Atualize a tela.");

    if (paid) {
      await recordTimelineEvent({
        orderId: order.id,
        type: "ORDER_CANCELED",
        title: "Cancelado após pagamento: estornar no Asaas",
        description: `Cancelado por ${session.name}. O pagamento online já estava confirmado e precisa ser estornado manualmente.`,
        metadata: { canceledByUserId: session.userId, refundRequired: true },
      });
    }

    // Pedido cancelado não pode mais ser pago: remove a cobrança pendente no Asaas.
    after(() => cancelPendingCharges(order.id).catch(() => undefined));
    // As milhas que o pedido tinha rendido voltam.
    after(() => reverseOrderMiles(order.id).catch(() => undefined));
    // Razão financeiro: estorno compensatório se o pedido já tinha virado receita.
    after(() => syncOrderBooks(order.id));

    return success({ status: "CANCELED" as const });
  });
}

/** Confirma que o dono já ajustou/cancelou o pedido no Saipos após estorno ou chargeback. */
export async function reconcileSaiposAdjustment(input: unknown): Promise<ActionResult<null>> {
  return guardOwner(async (session) => {
    const parsed = idInputSchema.safeParse({ id: (input as { orderId?: unknown } | null)?.orderId });
    if (!parsed.success) return fromZod(parsed.error);

    const now = new Date();
    const updated = await db
      .update(orders)
      .set({ saiposCancelStatus: "RECONCILED", reconciledAt: now, reconciledBy: session.name, updatedAt: now })
      .where(
        and(
          eq(orders.id, parsed.data.id),
          eq(orders.tenantId, session.tenantId),
          eq(orders.saiposCancelStatus, "MANUAL_ACTION_REQUIRED"),
        ),
      )
      .returning({ id: orders.id });
    if (updated.length === 0) return failure("Este pedido não tem ajuste pendente no Saipos.");

    await recordTimelineEvent({
      orderId: parsed.data.id,
      type: "SAIPOS_RECONCILED",
      title: "Ajuste no Saipos confirmado",
      description: `Conciliado manualmente por ${session.name}.`,
      metadata: { reconciledBy: session.name, reconciledByUserId: session.userId },
    });
    return success(null);
  });
}

export type OrderTimelineItem = {
  id: string;
  type: OrderTimelineEventType;
  title: string;
  description: string | null;
  createdAt: string;
};

/** Linha do tempo cronológica de um pedido (somente o próprio tenant). */
export async function getOrderTimeline(input: unknown): Promise<ActionResult<OrderTimelineItem[]>> {
  return guard(async (session) => {
    const parsed = idInputSchema.safeParse({ id: (input as { orderId?: unknown } | null)?.orderId });
    if (!parsed.success) return fromZod(parsed.error);

    const rows = await db
      .select({
        id: orderTimelineEvents.id,
        type: orderTimelineEvents.type,
        title: orderTimelineEvents.title,
        description: orderTimelineEvents.description,
        createdAt: orderTimelineEvents.createdAt,
      })
      .from(orderTimelineEvents)
      .innerJoin(orders, eq(orders.id, orderTimelineEvents.orderId))
      .where(and(eq(orderTimelineEvents.orderId, parsed.data.id), eq(orders.tenantId, session.tenantId)))
      .orderBy(asc(orderTimelineEvents.createdAt));

    return success(rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })));
  });
}

const CHANNEL_LABELS ={ COUNTER: "Balcão", WHATSAPP: "WhatsApp" } as const;

/** Lança um pedido recebido fora do site (balcão/WhatsApp) direto em "Novos", na fila da cozinha. */
export async function createManualOrder(input: unknown): Promise<ActionResult<{ orderNumber: number }>> {
  return guard(async (session) => {
    const parsed = manualOrderSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const data = parsed.data;

    const repeatedNumber = async () => {
      if (!data.idempotencyKey) return null;
      const [found] = await db
        .select({ orderNumber: orders.orderNumber })
        .from(orders)
        .where(and(eq(orders.tenantId, session.tenantId), eq(orders.idempotencyKey, data.idempotencyKey)))
        .limit(1);
      return found?.orderNumber ?? null;
    };
    const existingNumber = await repeatedNumber();
    if (existingNumber !== null) return success({ orderNumber: existingNumber });
    if (await isTenantSuspended(session.tenantId)) return failure(SUSPENDED_ORDER_ERROR);

    const catalog = (await loadCatalog(session.tenantId)).flatMap((c) => c.products);
    const isDelivery = data.deliveryType === "DELIVERY";

    // Preço sempre do servidor. Frete é informado pelo operador (sem zona/distância no balcão).
    const calc = calculateCart({
      items: data.items.map((i) => ({ ...i, addons: [] })),
      catalog,
      deliveryType: "PICKUP",
      deliveryZone: null,
      minOrderCents: 0,
      paymentMethod: data.paymentMethod,
    });
    if (!calc.ok) return failure(calc.errors.map((e) => e.message).join(" "));

    const deliveryFeeCents = isDelivery ? data.deliveryFeeCents : 0;
    const totalCents = calc.subtotalCents + deliveryFeeCents;

    // Cliente por telefone (mantém o nome já cadastrado; nunca toca em senha/credenciais).
    let [customer] = await db
      .select()
      .from(customers)
      .where(and(eq(customers.tenantId, session.tenantId), eq(customers.phone, data.customerPhone)))
      .limit(1);
    if (!customer) {
      [customer] = await db
        .insert(customers)
        .values({ tenantId: session.tenantId, name: data.customerName, phone: data.customerPhone })
        .onConflictDoNothing()
        .returning();
      if (!customer) {
        [customer] = await db
          .select()
          .from(customers)
          .where(and(eq(customers.tenantId, session.tenantId), eq(customers.phone, data.customerPhone)))
          .limit(1);
      }
    }
    if (!customer) return failure("Não foi possível registrar o cliente.");

    const notes = [`[${CHANNEL_LABELS[data.channel]}]`, data.notes].filter(Boolean).join(" ");

    for (let attempt = 0; attempt < 5; attempt++) {
      const [row] = await db
        .select({ last: max(orders.orderNumber) })
        .from(orders)
        .where(eq(orders.tenantId, session.tenantId));
      const orderNumber = (row?.last ?? 100) + 1;
      const orderId = crypto.randomUUID();

      try {
        await db.batch([
          db.insert(orders).values({
            id: orderId,
            tenantId: session.tenantId,
            customerId: customer.id,
            orderNumber,
            status: "RECEIVED",
            deliveryType: data.deliveryType,
            addressSnapshot: isDelivery
              ? {
                  neighborhood: data.neighborhood ?? "",
                  street: data.street ?? "",
                  number: data.number ?? "",
                  complement: null,
                  reference: data.reference || null,
                  deliveryZoneId: null,
                }
              : null,
            paymentMethod: data.paymentMethod,
            subtotalCents: calc.subtotalCents,
            deliveryFeeCents,
            totalCents,
            notes,
            idempotencyKey: data.idempotencyKey ?? null,
          }),
          db.insert(orderItems).values(
            calc.lines.map((line) => ({
              tenantId: session.tenantId,
              orderId,
              productId: line.productId,
              productNameSnapshot: line.productName,
              unitPriceCentsSnapshot: line.unitPriceCents,
              quantity: line.quantity,
              addonsSnapshot: [],
              totalItemCents: line.totalItemCents,
            })),
          ),
        ]);
        after(() => sendOrderToSaipos(orderId));
        return success({ orderNumber });
      } catch (error) {
        const e = error as { code?: string; cause?: { code?: string } };
        if (e.code !== "23505" && e.cause?.code !== "23505") throw error;
        const winner = await repeatedNumber();
        if (winner !== null) return success({ orderNumber: winner });
      }
    }
    return failure("Não foi possível registrar o pedido. Tente novamente.");
  });
}

/* ------------------------------------------------------------------ */
/* Cardápio: categorias                                                */
/* ------------------------------------------------------------------ */

export async function saveCategory(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardOwner(async (session) => {
    const parsed = categoryInputSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const { id, ...values } = parsed.data;

    if (id) {
      const updated = await db
        .update(categories)
        .set(values)
        .where(and(eq(categories.id, id), eq(categories.tenantId, session.tenantId)))
        .returning({ id: categories.id });
      if (updated.length === 0) return failure("Categoria não encontrada.");
      revalidateStoreCache(CACHE_TAGS.menu);
      return success({ id });
    }

    const [row] = await db
      .insert(categories)
      .values({ tenantId: session.tenantId, ...values })
      .returning({ id: categories.id });
    revalidateStoreCache(CACHE_TAGS.menu);
    return success({ id: row.id });
  });
}

export async function deleteCategory(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = idInputSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);

    const deleted = await db
      .delete(categories)
      .where(and(eq(categories.id, parsed.data.id), eq(categories.tenantId, session.tenantId)))
      .returning({ id: categories.id });
    if (deleted.length === 0) return failure("Categoria não encontrada.");
    revalidateStoreCache(CACHE_TAGS.menu);
    return success(null);
  });
}

/* ------------------------------------------------------------------ */
/* Cardápio: produtos                                                  */
/* ------------------------------------------------------------------ */

export async function saveProduct(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardOwner(async (session) => {
    const parsed = productInputSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const { id, ...values } = parsed.data;

    const [category] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(and(eq(categories.id, values.categoryId), eq(categories.tenantId, session.tenantId)))
      .limit(1);
    if (!category) return failure("Categoria inválida.");

    /* Foto nova (ou trocada): o arquivo enviado precisa ser mesmo uma imagem. Foto que já estava salva não é rebuscada. */
    if (values.imageUrl) {
      const [existing] = id
        ? await db.select({ imageUrl: products.imageUrl }).from(products).where(and(eq(products.id, id), eq(products.tenantId, session.tenantId))).limit(1)
        : [];
      if (values.imageUrl !== existing?.imageUrl) {
        const foreign = checkProductImage(values.imageUrl, session.tenantId, process.env.R2_PUBLIC_URL, process.env.MEDIA_EXTRA_HOSTS);
        if (foreign) return failure(foreign);
        const imageCheck = await verifyMediaImage(values.imageUrl);
        if (!imageCheck.ok) return failure(imageCheck.error);
      }
    }

    if (id) {
      const updated = await db
        .update(products)
        .set(values)
        .where(and(eq(products.id, id), eq(products.tenantId, session.tenantId)))
        .returning({ id: products.id });
      if (updated.length === 0) return failure("Produto não encontrado.");
      revalidateStoreCache(CACHE_TAGS.menu);
      return success({ id });
    }

    /* Produto novo entra no fim da categoria; depois a ordem se ajusta arrastando na lista. */
    const [last] = await db
      .select({ value: max(products.sortOrder) })
      .from(products)
      .where(and(eq(products.categoryId, values.categoryId), eq(products.tenantId, session.tenantId)));
    const [row] = await db
      .insert(products)
      .values({ tenantId: session.tenantId, ...values, sortOrder: (last?.value ?? 0) + 1 })
      .returning({ id: products.id });
    revalidateStoreCache(CACHE_TAGS.menu);
    return success({ id: row.id });
  });
}

/** Grava a ordem dos produtos de uma categoria conforme a lista arrastada (somente OWNER). */
export async function reorderProducts(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = reorderProductsSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const { categoryId, orderedIds } = parsed.data;
    if (new Set(orderedIds).size !== orderedIds.length) return failure("Lista de produtos inválida.");

    const owned = await db
      .select({ id: products.id })
      .from(products)
      .where(
        and(
          eq(products.tenantId, session.tenantId),
          eq(products.categoryId, categoryId),
          inArray(products.id, orderedIds),
        ),
      );
    if (owned.length !== orderedIds.length) return failure("Produto não encontrado nesta categoria.");

    await Promise.all(
      orderedIds.map((id, index) =>
        db
          .update(products)
          .set({ sortOrder: index + 1 })
          .where(and(eq(products.id, id), eq(products.tenantId, session.tenantId))),
      ),
    );
    revalidateStoreCache(CACHE_TAGS.menu);
    return success(null);
  });
}

export async function deleteProduct(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = idInputSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);

    const deleted = await db
      .delete(products)
      .where(and(eq(products.id, parsed.data.id), eq(products.tenantId, session.tenantId)))
      .returning({ id: products.id });
    if (deleted.length === 0) return failure("Produto não encontrado.");
    revalidateStoreCache(CACHE_TAGS.menu);
    return success(null);
  });
}

/** Pausa rápida de produto. */
export async function toggleProductAvailability(input: unknown): Promise<ActionResult> {
  return guard(async (session) => {
    const parsed = toggleAvailabilitySchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);

    const updated = await db
      .update(products)
      .set({ isAvailable: parsed.data.isAvailable })
      .where(and(eq(products.id, parsed.data.id), eq(products.tenantId, session.tenantId)))
      .returning({ id: products.id });
    if (updated.length === 0) return failure("Produto não encontrado.");
    revalidateStoreCache(CACHE_TAGS.menu);
    return success(null);
  });
}

/** Edição rápida de preço/descrição (somente OWNER). */
export async function quickEditProduct(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = quickEditProductSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);

    const updated = await db
      .update(products)
      .set({ priceCents: parsed.data.priceCents, description: parsed.data.description || null })
      .where(and(eq(products.id, parsed.data.id), eq(products.tenantId, session.tenantId)))
      .returning({ id: products.id });
    if (updated.length === 0) return failure("Produto não encontrado.");
    revalidateStoreCache(CACHE_TAGS.menu);
    return success(null);
  });
}

/** Pausa rápida de um grupo inteiro: aplica a disponibilidade a todos os adicionais do grupo. */
export async function toggleAddonGroupAvailability(input: unknown): Promise<ActionResult> {
  return guard(async (session) => {
    const parsed = toggleAvailabilitySchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);

    const [group] = await db
      .select({ id: addonGroups.id })
      .from(addonGroups)
      .where(and(eq(addonGroups.id, parsed.data.id), eq(addonGroups.tenantId, session.tenantId)))
      .limit(1);
    if (!group) return failure("Grupo não encontrado.");

    await db
      .update(addons)
      .set({ isAvailable: parsed.data.isAvailable })
      .where(and(eq(addons.addonGroupId, group.id), eq(addons.tenantId, session.tenantId)));
    revalidateStoreCache(CACHE_TAGS.menu);
    return success(null);
  });
}

/* ------------------------------------------------------------------ */
/* Cardápio: grupos de adicionais e adicionais                         */
/* ------------------------------------------------------------------ */

export async function saveAddonGroup(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardOwner(async (session) => {
    const parsed = addonGroupInputSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const { id, ...values } = parsed.data;

    const [product] = await db
      .select({ id: products.id })
      .from(products)
      .where(and(eq(products.id, values.productId), eq(products.tenantId, session.tenantId)))
      .limit(1);
    if (!product) return failure("Produto inválido.");

    if (id) {
      const updated = await db
        .update(addonGroups)
        .set(values)
        .where(and(eq(addonGroups.id, id), eq(addonGroups.tenantId, session.tenantId)))
        .returning({ id: addonGroups.id });
      if (updated.length === 0) return failure("Grupo não encontrado.");
      revalidateStoreCache(CACHE_TAGS.menu);
      return success({ id });
    }

    const [row] = await db
      .insert(addonGroups)
      .values({ tenantId: session.tenantId, ...values })
      .returning({ id: addonGroups.id });
    revalidateStoreCache(CACHE_TAGS.menu);
    return success({ id: row.id });
  });
}

export async function deleteAddonGroup(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = idInputSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);

    const deleted = await db
      .delete(addonGroups)
      .where(and(eq(addonGroups.id, parsed.data.id), eq(addonGroups.tenantId, session.tenantId)))
      .returning({ id: addonGroups.id });
    if (deleted.length === 0) return failure("Grupo não encontrado.");
    revalidateStoreCache(CACHE_TAGS.menu);
    return success(null);
  });
}

export async function saveAddon(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardOwner(async (session) => {
    const parsed = addonInputSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const { id, ...values } = parsed.data;

    const [group] = await db
      .select({ id: addonGroups.id })
      .from(addonGroups)
      .where(and(eq(addonGroups.id, values.addonGroupId), eq(addonGroups.tenantId, session.tenantId)))
      .limit(1);
    if (!group) return failure("Grupo inválido.");

    if (id) {
      const updated = await db
        .update(addons)
        .set(values)
        .where(and(eq(addons.id, id), eq(addons.tenantId, session.tenantId)))
        .returning({ id: addons.id });
      if (updated.length === 0) return failure("Adicional não encontrado.");
      revalidateStoreCache(CACHE_TAGS.menu);
      return success({ id });
    }

    const [row] = await db
      .insert(addons)
      .values({ tenantId: session.tenantId, ...values })
      .returning({ id: addons.id });
    revalidateStoreCache(CACHE_TAGS.menu);
    return success({ id: row.id });
  });
}

export async function deleteAddon(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = idInputSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);

    const deleted = await db
      .delete(addons)
      .where(and(eq(addons.id, parsed.data.id), eq(addons.tenantId, session.tenantId)))
      .returning({ id: addons.id });
    if (deleted.length === 0) return failure("Adicional não encontrado.");
    revalidateStoreCache(CACHE_TAGS.menu);
    return success(null);
  });
}

/** Pausa rápida de adicional. */
export async function toggleAddonAvailability(input: unknown): Promise<ActionResult> {
  return guard(async (session) => {
    const parsed = toggleAvailabilitySchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);

    const updated = await db
      .update(addons)
      .set({ isAvailable: parsed.data.isAvailable })
      .where(and(eq(addons.id, parsed.data.id), eq(addons.tenantId, session.tenantId)))
      .returning({ id: addons.id });
    if (updated.length === 0) return failure("Adicional não encontrado.");
    revalidateStoreCache(CACHE_TAGS.menu);
    return success(null);
  });
}

/* ------------------------------------------------------------------ */
/* Configurações da loja                                               */
/* ------------------------------------------------------------------ */

/** Somente OWNER. O WhatsApp é gravado com DDI 55 (ex: (44) 99833-3450). */
export async function saveStoreSettings(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    if (session.role !== "OWNER") return failure("Apenas o proprietário pode alterar as configurações.");

    const parsed = storeSettingsSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const data = parsed.data;

    for (const day of Object.values(data.openingHours)) {
      if (day.enabled && day.open === day.close) {
        return failure("Abertura e fechamento não podem ser o mesmo horário.");
      }
    }

    await loadStoreSettings(session.tenantId); // garante o registro único

    /* O logo do cardápio só pode ser uma imagem enviada pelo painel para ESTA loja (ou o que já estava salvo). */
    const [currentTenant] = await db.select({ logoUrl: tenants.logoUrl }).from(tenants).where(eq(tenants.id, session.tenantId)).limit(1);
    const logoProblem = checkStoreLogo({
      next: data.logoUrl,
      current: currentTenant?.logoUrl,
      tenantId: session.tenantId,
      publicBase: process.env.R2_PUBLIC_URL,
      extraHosts: process.env.MEDIA_EXTRA_HOSTS,
    });
    if (logoProblem) return failure(logoProblem);
    /* O arquivo enviado precisa ser mesmo uma imagem (o upload vai direto ao bucket, sem passar pelo servidor). */
    if (data.logoUrl && data.logoUrl !== currentTenant?.logoUrl) {
      const imageCheck = await verifyMediaImage(data.logoUrl);
      if (!imageCheck.ok) return failure(imageCheck.error);
    }

    const instagram = data.instagramHandle ? normalizeInstagramHandle(data.instagramHandle) : null;
    if (data.instagramHandle && !instagram) return failure("Instagram inválido. Use só o @ da loja (ex.: @minhaloja).");

    const ownerPhone = data.ownerPhone === undefined ? undefined : (data.ownerPhone ?? "").replace(/\D/g, "") || null;
    if (ownerPhone && (await ownerPhoneTakenByOtherTenant(ownerPhone, session.tenantId))) {
      return failure("O telefone do proprietário já é o de outra loja. Use o seu próprio número.");
    }

    await db.batch([
      db
        .update(tenants)
        .set({
          name: data.name,
          phoneWhatsapp: data.phoneWhatsapp ? `55${data.phoneWhatsapp}` : null,
          logoUrl: data.logoUrl ?? null,
          /* Ausente = mantém; nulo/vazio = limpa. */
          ...(data.instagramHandle !== undefined ? { instagramHandle: instagram } : {}),
          primaryColor: data.primaryColor,
          minOrderCents: data.minOrderCents,
        })
        .where(eq(tenants.id, session.tenantId)),
      db
        .update(storeSettings)
        .set({
          autoAcceptOrders: data.autoAcceptOrders,
          estimatedDeliveryMinutes: data.estimatedDeliveryMinutes,
          openingHours: data.openingHours,
          address: data.address || null,
          ...(data.hasPhysicalAddress !== undefined ? { hasPhysicalAddress: data.hasPhysicalAddress } : {}),
          ...(ownerPhone !== undefined ? { ownerPhone } : {}),
        })
        .where(eq(storeSettings.tenantId, session.tenantId)),
    ]);

    revalidateStoreCache(CACHE_TAGS.storeConfig);
    return success(null);
  });
}

/** Switch Loja Aberta/Fechada do cabeçalho (qualquer operador). null volta ao horário automático. */
export async function setStoreOpenOverride(input: unknown): Promise<ActionResult> {
  return guard(async (session) => {
    const parsed = setOpenOverrideSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);

    if (await isTenantSuspended(session.tenantId)) return failure("A loja está suspensa: não é possível abrir. Fale com a Brasko.");
    await loadStoreSettings(session.tenantId);
    await db
      .update(storeSettings)
      .set({ isOpenOverride: parsed.data.isOpenOverride })
      .where(eq(storeSettings.tenantId, session.tenantId));

    revalidateStoreCache(CACHE_TAGS.storeConfig);
    return success(null);
  });
}

/* ------------------------------------------------------------------ */
/* Entregas: cobertura por raio e faixas de frete                      */
/* ------------------------------------------------------------------ */

export async function getAdminDeliveryRules(): Promise<DeliveryRules | null> {
  const session = await requireSession();
  const settings = await loadStoreSettings(session.tenantId);
  return settings?.deliveryRules ?? null;
}

export async function saveDeliveryRules(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = deliveryRulesSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);

    const current = await loadStoreSettings(session.tenantId); // garante o registro único
    await db
      .update(storeSettings)
      .set({ deliveryRules: { ...parsed.data, baseAddress: current?.address?.trim() || parsed.data.baseAddress } })
      .where(eq(storeSettings.tenantId, session.tenantId));

    revalidateStoreCache(CACHE_TAGS.deliveryRules);
    return success(null);
  });
}

/** Mensagens automáticas do bot (aviso de fechado, aviso de abertura, convite) — textos e atrasos. */
export async function getAdminBotMessages(): Promise<BotMessages | null> {
  const session = await requireSession();
  const settings = await loadStoreSettings(session.tenantId);
  return settings?.botMessages ?? null;
}

export async function saveBotMessages(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = botMessagesSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);

    await loadStoreSettings(session.tenantId); // garante o registro único
    await db
      .update(storeSettings)
      .set({ botMessages: parsed.data })
      .where(eq(storeSettings.tenantId, session.tenantId));
    revalidateStoreCache(CACHE_TAGS.storeConfig);
    return success(null);
  });
}

/** Impressão automática de comandas: regra, papel e vias (qualquer operador lê; só o dono altera). */
export async function getAdminPrintSettings(): Promise<PrintSettings> {
  const session = await requireSession();
  const settings = await loadStoreSettings(session.tenantId);
  return settings?.printSettings ?? DEFAULT_PRINT_SETTINGS;
}

export async function savePrintSettings(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = printSettingsSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    await loadStoreSettings(session.tenantId); // garante o registro único
    await db.update(storeSettings).set({ printSettings: parsed.data }).where(eq(storeSettings.tenantId, session.tenantId));
    return success(null);
  });
}

/** Estado do agente de impressão da loja (configurado? online?). Qualquer operador lê. */
export async function getPrintAgentStatus(): Promise<AgentStatus> {
  const session = await requireSession();
  return getAgentStatus(session.tenantId);
}

/** Gera a chave do agente (a anterior deixa de valer). O texto só aparece agora: depois só o hash existe. */
export async function createPrintAgentKey(): Promise<ActionResult<{ key: string }>> {
  return guardOwner(async (session) => success({ key: await rotateAgentKey(session.tenantId) }));
}

/** Manda uma comanda de teste pelo agente. Devolve o id para a tela acompanhar o resultado. */
export async function queuePrintTest(): Promise<ActionResult<{ jobId: string }>> {
  return guardOwner(async (session) => {
    const settings = await loadStoreSettings(session.tenantId);
    if (!settings) return failure("Loja não encontrada.");
    const agent = await getAgentStatus(session.tenantId);
    if (!agent.configured) return failure("Gere a chave do agente e instale-o no computador da impressora primeiro.");
    return success({ jobId: await queueTestPrint(session.tenantId, settings.printSettings) });
  });
}

export async function getPrintTestResult(input: unknown): Promise<ActionResult<{ status: string; error: string | null }>> {
  return guardOwner(async (session) => {
    const parsed = z.object({ jobId: z.string().uuid() }).safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const job = await getPrintJob(session.tenantId, parsed.data.jobId);
    if (!job) return failure("Teste não encontrado.");
    return success({ status: job.status, error: job.lastError });
  });
}

const claimPrintSchema = z.object({
  orderId: z.string().uuid(),
  reason: z.enum(["ALL", "SAIPOS_FAILED", "SAIPOS_OFF", "SAIPOS_SLOW", "MANUAL"]),
});

/**
 * Reivindica a impressão de um pedido: só UM computador ganha (o UPDATE só acerta quem encontra `printed_at` vazio),
 * então duas telas abertas nunca imprimem a mesma comanda. Qualquer operador pode (a cozinha imprime).
 */
export async function claimOrderPrint(input: unknown): Promise<ActionResult<{ claimed: boolean }>> {
  const session = await getAdminSession();
  if (!session) return failure("Sessão expirada. Faça login novamente.");
  const parsed = claimPrintSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const claimed = await db
    .update(orders)
    .set({ printedAt: new Date(), printReason: parsed.data.reason })
    .where(and(eq(orders.id, parsed.data.orderId), eq(orders.tenantId, session.tenantId), isNull(orders.printedAt)))
    .returning({ id: orders.id });
  return success({ claimed: claimed.length > 0 });
}

/** Base de conhecimento da Malu (perguntas e respostas da casa). */
export async function getAdminBotKnowledge(): Promise<KnowledgeEntry[]> {
  const session = await requireSession();
  const settings = await loadStoreSettings(session.tenantId);
  return settings?.botKnowledge ?? [];
}

export async function saveBotKnowledge(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = knowledgeSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);

    await loadStoreSettings(session.tenantId); // garante o registro único
    await db
      .update(storeSettings)
      .set({ botKnowledge: parsed.data })
      .where(eq(storeSettings.tenantId, session.tenantId));
    revalidateStoreCache(CACHE_TAGS.storeConfig);
    return success(null);
  });
}

/* ------------------------------------------------------------------ */
/* Equipe (somente OWNER)                                              */
/* ------------------------------------------------------------------ */

export type AdminTeamMember = {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  isActive: boolean;
  createdAt: string;
};

export async function getAdminTeam(): Promise<AdminTeamMember[]> {
  const session = await requireSession();
  if (session.role !== "OWNER") return [];
  const rows = await db
    .select({
      id: adminUsers.id,
      name: adminUsers.name,
      email: adminUsers.email,
      role: adminUsers.role,
      isActive: adminUsers.isActive,
      createdAt: adminUsers.createdAt,
    })
    .from(adminUsers)
    .where(eq(adminUsers.tenantId, session.tenantId))
    .orderBy(asc(adminUsers.createdAt));
  return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
}

export async function createTeamMember(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardOwner(async (session) => {
    const parsed = teamMemberInputSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const data = parsed.data;

    /* O e-mail identifica a pessoa e a loja no login: não pode se repetir em NENHUMA loja. */
    if (await isAdminEmailTaken(data.email)) return failure("Este e-mail já está em uso. Use outro.");

    const passwordHash = await bcrypt.hash(data.password, 10);
    try {
      const [row] = await db
        .insert(adminUsers)
        .values({
          tenantId: session.tenantId,
          name: data.name,
          email: data.email,
          passwordHash,
          role: data.role,
        })
        .returning({ id: adminUsers.id });
      return success({ id: row.id });
    } catch (error) {
      const e = error as { code?: string; cause?: { code?: string } };
      if (e.code === "23505" || e.cause?.code === "23505") return failure("Este e-mail já está em uso. Use outro.");
      throw error;
    }
  });
}

export async function setTeamMemberActive(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = setTeamMemberActiveSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const { id, isActive } = parsed.data;

    if (!isActive) {
      if (id === session.userId) return failure("Você não pode desativar o seu próprio acesso.");

      const [target] = await db
        .select({ role: adminUsers.role })
        .from(adminUsers)
        .where(and(eq(adminUsers.id, id), eq(adminUsers.tenantId, session.tenantId)))
        .limit(1);
      if (!target) return failure("Usuário não encontrado.");
      if (target.role === "OWNER") {
        const owners = await db
          .select({ id: adminUsers.id })
          .from(adminUsers)
          .where(
            and(
              eq(adminUsers.tenantId, session.tenantId),
              eq(adminUsers.role, "OWNER"),
              eq(adminUsers.isActive, true),
            ),
          );
        if (owners.length <= 1) return failure("A loja precisa de ao menos um proprietário ativo.");
      }
    }

    const updated = await db
      .update(adminUsers)
      .set({ isActive })
      .where(and(eq(adminUsers.id, id), eq(adminUsers.tenantId, session.tenantId)))
      .returning({ id: adminUsers.id });
    if (updated.length === 0) return failure("Usuário não encontrado.");
    invalidateAdminActiveCache(session.tenantId, id);
    return success(null);
  });
}

/* ------------------------------------------------------------------ */
/* Cupons promocionais (somente OWNER)                                 */
/* ------------------------------------------------------------------ */

export type AdminCoupon = {
  id: string;
  code: string;
  type: "PERCENT" | "FIXED";
  value: number;
  minOrderCents: number;
  maxUses: number | null;
  usedCount: number;
  isActive: boolean;
  expiresAt: string | null;
  firstOrderOnly: boolean;
  maxUsesPerCustomer: number | null;
  validWeekdays: number[] | null;
  validFromMinute: number | null;
  validToMinute: number | null;
  freeShipping: boolean;
  freeProductId: string | null;
  freeProductName: string | null;
  /** Cupom pessoal (campanha, milhas ou carrinho): de um cliente só, não serve para divulgar. */
  personal: boolean;
  /** Só nos pessoais: dono do cupom (telefone mascarado). */
  customerName: string | null;
  customerPhone: string | null;
  createdAt: string;
};

export async function getAdminCoupons(): Promise<AdminCoupon[]> {
  const session = await requireSession();
  if (session.role !== "OWNER") return [];
  const rows = await db
    .select({
      id: coupons.id,
      code: coupons.code,
      type: coupons.type,
      value: coupons.value,
      minOrderCents: coupons.minOrderCents,
      maxUses: coupons.maxUses,
      usedCount: coupons.usedCount,
      isActive: coupons.isActive,
      expiresAt: coupons.expiresAt,
      firstOrderOnly: coupons.firstOrderOnly,
      maxUsesPerCustomer: coupons.maxUsesPerCustomer,
      validWeekdays: coupons.validWeekdays,
      validFromMinute: coupons.validFromMinute,
      validToMinute: coupons.validToMinute,
      freeShipping: coupons.freeShipping,
      freeProductId: coupons.freeProductId,
      freeProductName: products.name,
      customerId: coupons.customerId,
      customerName: customers.name,
      customerPhone: customers.phone,
      createdAt: coupons.createdAt,
    })
    .from(coupons)
    .leftJoin(products, eq(products.id, coupons.freeProductId))
    .leftJoin(customers, eq(customers.id, coupons.customerId))
    .where(eq(coupons.tenantId, session.tenantId))
    .orderBy(desc(coupons.createdAt));
  return rows.map(({ customerId, customerPhone, createdAt, ...r }) => ({
    ...r,
    expiresAt: r.expiresAt ? r.expiresAt.toISOString() : null,
    personal: customerId !== null,
    customerPhone: customerPhone ? maskPhone(customerPhone) : null,
    createdAt: createdAt.toISOString(),
  }));
}

export async function saveCoupon(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardOwner(async (session) => {
    const parsed = couponInputSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const { id, ...values } = parsed.data;

    if (values.freeProductId) {
      const [product] = await db
        .select({ id: products.id })
        .from(products)
        .where(and(eq(products.id, values.freeProductId), eq(products.tenantId, session.tenantId)))
        .limit(1);
      if (!product) return failure("Produto do brinde não encontrado.");
    }

    try {
      if (id) {
        const updated = await db
          .update(coupons)
          .set(values)
          .where(and(eq(coupons.id, id), eq(coupons.tenantId, session.tenantId)))
          .returning({ id: coupons.id });
        if (updated.length === 0) return failure("Cupom não encontrado.");
        return success({ id });
      }
      const [row] = await db
        .insert(coupons)
        .values({ tenantId: session.tenantId, ...values })
        .returning({ id: coupons.id });
      return success({ id: row.id });
    } catch (error) {
      const e = error as { code?: string; cause?: { code?: string } };
      if (e.code === "23505" || e.cause?.code === "23505") return failure("Já existe um cupom com este código.");
      throw error;
    }
  });
}

export async function setCouponActive(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = setCouponActiveSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const updated = await db
      .update(coupons)
      .set({ isActive: parsed.data.isActive })
      .where(and(eq(coupons.id, parsed.data.id), eq(coupons.tenantId, session.tenantId)))
      .returning({ id: coupons.id });
    if (updated.length === 0) return failure("Cupom não encontrado.");
    return success(null);
  });
}

export async function deleteCoupon(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = idInputSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const deleted = await db
      .delete(coupons)
      .where(and(eq(coupons.id, parsed.data.id), eq(coupons.tenantId, session.tenantId)))
      .returning({ id: coupons.id });
    if (deleted.length === 0) return failure("Cupom não encontrado.");
    return success(null);
  });
}

/* ------------------------------------------------------------------ */
/* Campanhas de remarketing (somente OWNER)                            */
/* ------------------------------------------------------------------ */

const marketingSettingsInputSchema = z
  .object({
    enabled: z.boolean(),
    discountMinPercent: z.number().int().min(1, "Desconto mínimo: de 1% a 90%.").max(90),
    discountMaxPercent: z.number().int().min(1).max(90, "Desconto máximo: até 90%."),
    fanBonusPercent: z.number().int().min(0).max(50),
    couponValidHours: z.number().int().min(1, "Validade do cupom: de 1 a 336 horas.").max(336),
    couponMinOrderCents: z.number().int().min(0).max(1_000_000),
    minDaysBetween: z.number().int().min(1, "Intervalo entre mensagens: de 1 a 90 dias.").max(90),
    sendFromHour: z.number().int().min(0).max(23),
    sendUntilHour: z.number().int().min(1).max(24),
    targetAtRisk: z.boolean(),
    targetLost: z.boolean(),
    targetNew: z.boolean(),
    targetFrequent: z.boolean(),
    maxPerDay: z.number().int().min(0, "Limite por dia: de 0 a 500 (0 = sem limite).").max(500),
  })
  .refine((v) => v.discountMinPercent <= v.discountMaxPercent, {
    path: ["discountMaxPercent"],
    message: "O desconto máximo precisa ser maior ou igual ao mínimo.",
  })
  .refine((v) => v.sendFromHour < v.sendUntilHour, {
    path: ["sendUntilHour"],
    message: "O horário final precisa ser depois do inicial.",
  });

export type AdminMarketing = {
  config: MarketingConfig;
  stats: {
    sent30d: number;
    waitingTemplate30d: number;
    failed30d: number;
    converted30d: number;
    atRisk: number;
    lost: number;
    fans: number;
  };
  whatsappTemplateConfigured: boolean;
};

export async function getAdminMarketing(): Promise<AdminMarketing | null> {
  const session = await requireSession();
  if (session.role !== "OWNER") return null;
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const [config, sends, profiles] = await Promise.all([
    loadMarketingConfig(session.tenantId),
    db
      .select({ status: marketingSends.status, outcome: marketingSends.outcome, couponId: marketingSends.couponId })
      .from(marketingSends)
      .where(and(eq(marketingSends.tenantId, session.tenantId), gte(marketingSends.createdAt, since))),
    loadCustomerProfiles(session.tenantId),
  ]);

  const sentCouponIds = sends.filter((s) => s.status === "SENT" && s.couponId).map((s) => s.couponId as string);
  // Convertido = o cupom enviado virou pedido com pagamento confirmado (cupom consumido).
  const converted = sentCouponIds.length
    ? await db
        .select({ id: orders.id })
        .from(orders)
        .where(and(eq(orders.tenantId, session.tenantId), inArray(orders.couponId, sentCouponIds), isNotNull(orders.couponConsumedAt)))
    : [];

  return {
    config,
    stats: {
      sent30d: sends.filter((s) => s.status === "SENT").length,
      waitingTemplate30d: sends.filter((s) => s.outcome === "WAITING_TEMPLATE").length,
      failed30d: sends.filter((s) => s.status === "FAILED").length,
      converted30d: converted.length,
      atRisk: profiles.filter((p) => p.segment === "AT_RISK").length,
      lost: profiles.filter((p) => p.segment === "LOST").length,
      fans: profiles.filter((p) => p.isFan).length,
    },
    whatsappTemplateConfigured: !!process.env.WHATSAPP_TEMPLATE_WINBACK?.trim(),
  };
}

export async function saveMarketingSettings(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = marketingSettingsInputSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    await db
      .insert(marketingSettings)
      .values({ tenantId: session.tenantId, ...parsed.data })
      .onConflictDoUpdate({ target: marketingSettings.tenantId, set: { ...parsed.data, updatedAt: new Date() } });
    return success(null);
  });
}

/* ------------------------------------------------------------------ */
/* Programa de milhas (somente OWNER)                                  */
/* ------------------------------------------------------------------ */

const milesSettingsInputSchema = z.object({
  enabled: z.boolean(),
  milesPerReal: z.number().int().min(1, "Acúmulo por R$ 1: de 1 a 100.").max(100),
  validityMonths: z.number().int().min(0, "Validade: de 0 (sem validade) a 60 meses.").max(60),
  rewardCouponValidDays: z.number().int().min(1, "Validade do cupom: de 1 a 180 dias.").max(180),
  welcomeBonusMiles: z.number().int().min(0, "Bônus de boas-vindas: de 0 a 10.000.").max(10_000),
  cashbackMilesPerReal: z.number().int().min(1, "Quanto vale R$ 1 de desconto: de 1 a 10.000.").max(10_000),
  cashbackMinMiles: z.number().int().min(100, "Mínimo para trocar: pelo menos 100.").max(1_000_000),
  cashbackCapPercent: z.number().int().min(0, "Teto do cashback: de 0 (sem teto) a 100%.").max(100),
  redeemMinOrderCents: z.number().int().min(0).max(1_000_000),
  rollingValidityDays: z.number().int().min(0, "Validade renovável: de 0 (desligada) a 365 dias.").max(365),
  tierWindowDays: z.number().int().min(7, "Janela dos níveis: de 7 a 365 dias.").max(365),
  executiveMinOrders: z.number().int().min(0).max(1000),
  executiveMultiplierPct: z.number().int().min(100, "Multiplicador: no mínimo 100% (1x).").max(500),
  firstClassMinOrders: z.number().int().min(0).max(1000),
  firstClassMultiplierPct: z.number().int().min(100, "Multiplicador: no mínimo 100% (1x).").max(500),
  tierBenefitCents: z.number().int().min(0).max(100_000),
  tierBenefitMinOrderCents: z.number().int().min(0).max(1_000_000),
  firstClassFreeShipping: z.boolean(),
});

const milesRewardInputSchema = z.object({
  id: z.string().uuid().nullish(),
  name: z.string().trim().min(2, "Informe o nome da recompensa.").max(80),
  milesCost: z.number().int().min(1, "Custo da recompensa: no mínimo 1.").max(1_000_000),
  discountCents: z.number().int().min(0).max(1_000_000),
  minOrderCents: z.number().int().min(0).max(1_000_000),
  /** Item grátis: 1 unidade deste produto (substitui o desconto em R$). */
  freeProductId: z.string().uuid().nullish(),
  isActive: z.boolean(),
});

const milesMissionInputSchema = z.object({
  id: z.string().uuid().nullish(),
  name: z.string().trim().min(2, "Informe o nome da missão.").max(80),
  period: z.enum(["WEEK", "MONTH"]),
  targetOrders: z.number().int().min(1, "Meta: de 1 a 31 pedidos.").max(31),
  minOrderCents: z.number().int().min(0).max(1_000_000),
  bonusMiles: z.number().int().min(1, "Bônus da missão: no mínimo 1.").max(1_000_000),
  isActive: z.boolean(),
});

export type AdminMilesDashboard = {
  activeCustomers30d: number;
  recurringCustomers30d: number;
  recurringRevenueCents30d: number;
  /** Últimos 7 dias, do mais antigo ao mais recente. */
  spendByDay: { label: string; cents: number }[];
  top: { name: string; orders: number; spendCents: number }[];
};

export type AdminMiles = {
  missions: {
    id: string;
    name: string;
    period: "WEEK" | "MONTH";
    targetOrders: number;
    minOrderCents: number;
    bonusMiles: number;
    isActive: boolean;
  }[];
  dashboard: AdminMilesDashboard;
  config: MilesConfig;
  rewards: {
    id: string;
    name: string;
    milesCost: number;
    discountCents: number;
    minOrderCents: number;
    freeProductId: string | null;
    freeProductName: string | null;
    isActive: boolean;
  }[];
  products: { id: string; name: string; priceCents: number }[];
  stats: { issued30d: number; redeemed30d: number; customersWithMiles: number; couponsRedeemed30d: number };
};

export async function getAdminMiles(): Promise<AdminMiles | null> {
  const session = await requireSession();
  if (session.role !== "OWNER") return null;
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const [config, rewards, ledger] = await Promise.all([
    loadMilesConfig(session.tenantId),
    db
      .select({
        id: milesRewards.id,
        name: milesRewards.name,
        milesCost: milesRewards.milesCost,
        discountCents: milesRewards.discountCents,
        minOrderCents: milesRewards.minOrderCents,
        freeProductId: milesRewards.freeProductId,
        freeProductName: products.name,
        isActive: milesRewards.isActive,
      })
      .from(milesRewards)
      .leftJoin(products, eq(products.id, milesRewards.freeProductId))
      .where(eq(milesRewards.tenantId, session.tenantId))
      .orderBy(asc(milesRewards.milesCost)),
    db
      .select({ type: milesLedger.type, miles: milesLedger.miles, customerId: milesLedger.customerId, createdAt: milesLedger.createdAt })
      .from(milesLedger)
      .where(eq(milesLedger.tenantId, session.tenantId)),
  ]);

  const missions = await db
    .select({
      id: milesMissions.id,
      name: milesMissions.name,
      period: milesMissions.period,
      targetOrders: milesMissions.targetOrders,
      minOrderCents: milesMissions.minOrderCents,
      bonusMiles: milesMissions.bonusMiles,
      isActive: milesMissions.isActive,
    })
    .from(milesMissions)
    .where(eq(milesMissions.tenantId, session.tenantId))
    .orderBy(asc(milesMissions.bonusMiles));

  // Painel de resultados (30 dias): pedidos válidos = nem cancelados, nem aguardando pagamento.
  const validOrders = await db
    .select({
      customerId: orders.customerId,
      createdAt: orders.createdAt,
      totalCents: orders.totalCents,
      name: customers.name,
    })
    .from(orders)
    .innerJoin(customers, eq(customers.id, orders.customerId))
    .where(
      and(
        eq(orders.tenantId, session.tenantId),
        gte(orders.createdAt, since),
        notInArray(orders.status, ["CANCELED", "AWAITING_PAYMENT"]),
      ),
    );
  const perCustomer = new Map<string, { name: string; orders: number; spendCents: number }>();
  for (const o of validOrders) {
    const cur = perCustomer.get(o.customerId) ?? { name: o.name.trim().split(/\s+/)[0] ?? o.name, orders: 0, spendCents: 0 };
    cur.orders += 1;
    cur.spendCents += o.totalCents;
    perCustomer.set(o.customerId, cur);
  }
  const recurring = [...perCustomer.values()].filter((c) => c.orders >= 2);
  const dayFmt = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });
  const spendByDay = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(Date.now() - (6 - i) * 24 * 60 * 60 * 1000);
    const label = dayFmt.format(day);
    const cents = validOrders.filter((o) => dayFmt.format(o.createdAt) === label).reduce((s, o) => s + o.totalCents, 0);
    return { label, cents };
  });
  const dashboard: AdminMilesDashboard = {
    activeCustomers30d: perCustomer.size,
    recurringCustomers30d: recurring.length,
    recurringRevenueCents30d: recurring.reduce((s, c) => s + c.spendCents, 0),
    spendByDay,
    top: [...perCustomer.values()].sort((a, b) => b.spendCents - a.spendCents).slice(0, 5),
  };

  const recent = ledger.filter((l) => l.createdAt >= since);
  const productList = await db
    .select({ id: products.id, name: products.name, priceCents: products.priceCents })
    .from(products)
    .where(eq(products.tenantId, session.tenantId))
    .orderBy(asc(products.name));
  return {
    missions,
    dashboard,
    config,
    rewards,
    products: productList,
    stats: {
      issued30d: recent.filter((l) => l.miles > 0).reduce((s, l) => s + l.miles, 0),
      redeemed30d: recent.filter((l) => l.type === "REDEEM").reduce((s, l) => s - l.miles, 0),
      customersWithMiles: new Set(ledger.map((l) => l.customerId)).size,
      couponsRedeemed30d: recent.filter((l) => l.type === "REDEEM").length,
    },
  };
}

export async function saveMilesSettings(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = milesSettingsInputSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    await db
      .insert(milesSettings)
      .values({ tenantId: session.tenantId, ...parsed.data })
      .onConflictDoUpdate({ target: milesSettings.tenantId, set: { ...parsed.data, updatedAt: new Date() } });
    revalidateStoreCache(CACHE_TAGS.storeConfig);
    return success(null);
  });
}

export async function saveMilesReward(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardOwner(async (session) => {
    const parsed = milesRewardInputSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const { id, freeProductId, ...rest } = parsed.data;
    const values = { ...rest, freeProductId: freeProductId ?? null };
    if (freeProductId) {
      const [product] = await db
        .select({ priceCents: products.priceCents })
        .from(products)
        .where(and(eq(products.id, freeProductId), eq(products.tenantId, session.tenantId)))
        .limit(1);
      if (!product) return failure("Produto não encontrado.");
      values.discountCents = product.priceCents;
    } else if (values.discountCents < 1) {
      return failure("Informe o desconto.");
    }
    if (id) {
      const updated = await db
        .update(milesRewards)
        .set(values)
        .where(and(eq(milesRewards.id, id), eq(milesRewards.tenantId, session.tenantId)))
        .returning({ id: milesRewards.id });
      if (updated.length === 0) return failure("Recompensa não encontrada.");
      revalidateStoreCache(CACHE_TAGS.storeConfig);
      return success({ id });
    }
    const [row] = await db
      .insert(milesRewards)
      .values({ tenantId: session.tenantId, ...values })
      .returning({ id: milesRewards.id });
    revalidateStoreCache(CACHE_TAGS.storeConfig);
    return success({ id: row.id });
  });
}

export async function deleteMilesReward(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = idInputSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const deleted = await db
      .delete(milesRewards)
      .where(and(eq(milesRewards.id, parsed.data.id), eq(milesRewards.tenantId, session.tenantId)))
      .returning({ id: milesRewards.id });
    if (deleted.length === 0) return failure("Recompensa não encontrada.");
    revalidateStoreCache(CACHE_TAGS.storeConfig);
    return success(null);
  });
}

export async function saveMilesMission(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardOwner(async (session) => {
    const parsed = milesMissionInputSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const { id, ...values } = parsed.data;
    if (id) {
      const updated = await db
        .update(milesMissions)
        .set(values)
        .where(and(eq(milesMissions.id, id), eq(milesMissions.tenantId, session.tenantId)))
        .returning({ id: milesMissions.id });
      if (updated.length === 0) return failure("Missão não encontrada.");
      return success({ id });
    }
    const [row] = await db
      .insert(milesMissions)
      .values({ tenantId: session.tenantId, ...values })
      .returning({ id: milesMissions.id });
    return success({ id: row.id });
  });
}

export async function deleteMilesMission(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = idInputSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const deleted = await db
      .delete(milesMissions)
      .where(and(eq(milesMissions.id, parsed.data.id), eq(milesMissions.tenantId, session.tenantId)))
      .returning({ id: milesMissions.id });
    if (deleted.length === 0) return failure("Missão não encontrada.");
    return success(null);
  });
}
