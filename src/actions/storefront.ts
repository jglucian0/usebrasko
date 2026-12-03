"use server";

import { and, desc, eq, inArray, max } from "drizzle-orm";
import { headers } from "next/headers";
import { after } from "next/server";
import { z } from "zod";

import { calculateCart, type CartCoupon } from "@/core/cart/calculate-cart";
import { deliveryAreaFor, type DeliveryArea } from "@/core/delivery/area";
import { calculateDeliveryQuote, fallbackZoneFor, resolveDeliveryZone, withQuotedFee } from "@/core/delivery/quote";
import { effectiveMinOrderCents } from "@/core/store/min-order";
import { onlyDigits } from "@/core/validation/document";
import { OTHER_ZONE_NAME } from "@/core/store/maringa-zones";
import type { DeliveryType, OrderStatus, PaymentMethod } from "@/core/schemas/common";
import { checkoutSchema } from "@/core/schemas/checkout";
import { isOnlinePaymentMethod } from "@/core/schemas/common";
import { cancelPendingCharges } from "@/infra/payments/asaas";
import { expireAbandonedOrders } from "@/infra/payments/expire-orders";
import { getMilesAccount } from "@/infra/miles/miles";
import { resolveOrderAttribution, sendPurchaseEvent } from "@/infra/marketing/attribution";
import { consumeOrderCoupon, isCouponClaimWithinLimit, lookupCoupon } from "@/infra/coupons";
import { isStoreOpenNow } from "@/lib/cron/guard";
import { openOfflineOrdersLimitError } from "@/infra/orders/open-offline-limit";
import type { CatalogDeliveryZone } from "@/core/schemas/product";
import { getStoreStatus, type OpeningHours, type StoreStatus } from "@/core/store/opening-hours";
import { nameInput } from "@/core/schemas/auth";
import { isProfileComplete } from "@/infra/auth/account";
import { getAuthSession } from "@/infra/auth/customer-session";
import { deleteCartSnapshot, saveCartSnapshot } from "@/infra/carts";
import { checkRateLimit, getClientIp } from "@/infra/security/rate-limit";
import { sendOrderToSaipos } from "@/lib/saipos";
import { db } from "@/infra/db";
import {
  loadCatalog,
  loadDeliveryZones,
  type CatalogCategoryWithStatus,
} from "@/infra/db/queries";
import {
  customerAddresses,
  customers,
  orderItems,
  orders,
  products,
  tenants,
  type AddressSnapshot,
  type OrderItemAddonSnapshot,
} from "@/infra/db/schema";
import { loadStoreSettings } from "@/infra/db/store-settings";
import { recordTimelineEvent } from "@/infra/db/timeline";
import { getTenantRef } from "@/infra/tenant/resolve";
import { buildStoreBrand, type StoreBrand } from "@/core/brand/store-brand";
import { cashbackDiscountCents } from "@/core/miles/ledger";
import { getCachedDeliveryZones, getCachedMenu, getCachedStoreConfig, getModulesOrAll } from "@/lib/cache/store-cache";

import { failure, fromZod, success, type ActionFailure, type ActionResult } from "./result";
import { resolveBackgroundColor } from "@/lib/color-utils";
import { isPickupOnly } from "@/infra/onboarding/status";
import { isOnlinePaymentAvailable } from "@/infra/payments/tenant-account";
import { isPassportBrand } from "@/core/themes/passport-travel/identity";

/* ------------------------------------------------------------------ */
/* Tipos públicos                                                      */
/* ------------------------------------------------------------------ */

export type PublicTenant = {
  /** Marca da loja nas telas públicas (nome, textos, endereço); a loja de marca própria mantém os textos fixos. */
  brand: StoreBrand;
  id: string;
  name: string;
  slug: string;
  phoneWhatsapp: string | null;
  logoUrl: string | null;
  /** Vitrine: Instagram e tema/textos do hero (nulo = padrão). */
  instagramHandle?: string | null;
  heroTheme?: string | null;
  heroBadgeText?: string | null;
  heroTitle?: string | null;
  heroSubtitle?: string | null;
  /** Endereço de exibição (modal "Ver info"); nulo quando a loja não atende em endereço físico. */
  address?: string | null;
  /** false = só delivery (sem retirada no balcão). Ausente = true. */
  hasPhysicalAddress?: boolean;
  primaryColor: string;
  /** Cor de fundo da vitrine cadastrada no /super-admin; clara = hero e cabeçalho claros. */
  surfaceColor?: string | null;
  minOrderCents: number;
  openingHours: OpeningHours;
  estimatedDeliveryMinutes: number;
  /** Programa de fidelidade definido pela plataforma (nome e ícone das abas do site). */
  loyaltyProgramName?: string;
  loyaltyIcon?: string;
  loyaltyUnitLabel?: string;
  loyaltyMode?: string;
  niche?: string;
  /** Tema da área do cliente e coleção de carimbos (governados no /super-admin). */
  customerPortalTheme?: string;
  enableStampsCollection?: boolean;
  /** Módulo de marketing/fidelidade ligado na loja (decide se a área do cliente mostra o card de fidelidade). */
  moduleMarketing?: boolean;
  /** Área de entrega da loja (cidade, ponto de partida, raio e faixas): o navegador calcula a prévia do frete com ela. */
  deliveryArea: DeliveryArea;
};

export type StorefrontData = {
  tenant: PublicTenant;
  categories: CatalogCategoryWithStatus[];
  zones: CatalogDeliveryZone[];
  store: StoreStatus;
};

export type CustomerOrderItemView = {
  productId: string | null;
  name: string;
  quantity: number;
  unitPriceCents: number;
  totalItemCents: number;
  addons: OrderItemAddonSnapshot[];
};

export type CustomerOrderView = {
  id: string;
  orderNumber: number;
  status: OrderStatus;
  deliveryType: DeliveryType;
  paymentMethod: PaymentMethod;
  subtotalCents: number;
  deliveryFeeCents: number;
  totalCents: number;
  cancelReason: string | null;
  createdAt: string;
  items: CustomerOrderItemView[];
  /** Snapshot do endereço de entrega (null em retirada). */
  address: AddressSnapshot | null;
};

export type CustomerOrdersData = {
  customerName: string;
  /** Falta nome ou CPF: ainda precisa concluir o cadastro (sem senha). */
  needsRegistration: boolean;
  /** Apenas dígitos; exibido no card de dados da área do cliente. */
  customerPhone: string;
  orders: CustomerOrderView[];
  /** Resumo das milhas (saldo real do extrato). null = programa indisponível/erro. */
  miles: {
    enabled: boolean;
    available: number;
    milesPerReal: number;
    /** Menor meta de troca ainda não alcançada (recompensa ou cashback); null = já pode trocar tudo. */
    nextTarget: number | null;
    /** Saldo convertido em desconto (centavos), para lojas com mecânica de cashback. */
    cashbackCents: number;
  } | null;
};

/* ------------------------------------------------------------------ */
/* Leitura pública cacheada (menu / store-config / delivery-rules)     */
/* ------------------------------------------------------------------ */

export async function getStorefrontData(): Promise<StorefrontData | null> {
  const ref = await getTenantRef();
  if (!ref) return null;

  const [categories, config, zones, modules] = await Promise.all([
    getCachedMenu(ref.id),
    getCachedStoreConfig(ref.id),
    getCachedDeliveryZones(ref.id),
    getModulesOrAll(ref.id),
  ]);
  if (!config) return null;

  // O status aberto/fechado depende da hora atual: só os insumos são cacheados, o cálculo é a cada visita.
  const store = getStoreStatus({
    openingHours: config.settings.openingHours,
    isOpenOverride: config.settings.isOpenOverride,
  });

  return {
    tenant: {
      ...config.tenant,
      moduleMarketing: modules.marketing,
      surfaceColor: resolveBackgroundColor(config.tenant.theme),
      hasPhysicalAddress: config.settings.hasPhysicalAddress !== false,
      address: config.settings.hasPhysicalAddress === false ? null : (config.settings.address ?? null),
      brand: buildStoreBrand({
        name: config.tenant.name,
        slug: config.tenant.slug,
        address: config.settings.address ?? null,
        hasPhysicalAddress: config.settings.hasPhysicalAddress,
        instagramHandle: config.tenant.instagramHandle,
        flagship: isPassportBrand(config.tenant.slug),
      }),
      openingHours: config.settings.openingHours,
      estimatedDeliveryMinutes: config.settings.estimatedDeliveryMinutes,
      deliveryArea: deliveryAreaFor(isPassportBrand(config.tenant.slug), config.settings.deliveryRules),
    },
    categories,
    zones,
    store,
  };
}

/* ------------------------------------------------------------------ */
/* Criação de pedido                                                   */
/* ------------------------------------------------------------------ */

function isUniqueViolation(error: unknown): boolean {
  const e = error as { code?: string; cause?: { code?: string } } | null;
  return e?.code === "23505" || e?.cause?.code === "23505";
}

type KeyedOrder = { id: string; paymentMethod: PaymentMethod; status: OrderStatus };

async function findOrderByKey(
  tenantId: string,
  customerId: string,
  key: string,
): Promise<KeyedOrder | null> {
  const [row] = await db
    .select({ id: orders.id, paymentMethod: orders.paymentMethod, status: orders.status })
    .from(orders)
    .where(
      and(eq(orders.tenantId, tenantId), eq(orders.customerId, customerId), eq(orders.idempotencyKey, key)),
    )
    .limit(1);
  return row ?? null;
}

/** Pedido online aguardando pagamento vai para a tela de pagamento; o resto, para a área do cliente. */
function afterOrderPath(order: KeyedOrder): string {
  return isOnlinePaymentMethod(order.paymentMethod) && order.status === "AWAITING_PAYMENT"
    ? `/pagamento/${order.id}`
    : "/meus-pedidos";
}

/** Pedido registrado: o navegador faz a navegação (redirect() dentro da action trava a tela na Cloudflare). */
export type OrderPlaced = {
  ok: true;
  redirectTo: string;
  /** Pedido já aceito (pagamento na entrega/retirada): o navegador registra a compra. */
  purchase?: { orderId: string; totalCents: number };
};
const placed = (redirectTo: string, purchase?: OrderPlaced["purchase"]): OrderPlaced => ({ ok: true, redirectTo, ...(purchase ? { purchase } : {}) });

export async function createOrder(input: unknown): Promise<ActionFailure | OrderPlaced> {
  /* Primeira coisa: loja fechada (horário em cache) não acorda o Neon para criar pedido. */
  if ((await isStoreOpenNow()) === false) return failure("Estamos fora do horário de funcionamento.");

  const limit = await checkRateLimit({
    identifier: getClientIp(await headers()),
    route: "orders",
    limit: 6,
    windowSeconds: 600,
  });
  if (!limit.allowed) {
    const minutes = Math.max(1, Math.ceil(limit.retryAfterSeconds / 60));
    return failure(`Muitos pedidos em pouco tempo. Tente novamente em ${minutes} min.`);
  }

  const ref = await getTenantRef();
  if (!ref) return failure("Loja não encontrada.");

  /* Checkout autenticado: o cliente vem da sessão, nunca do que o formulário diz. */
  const session = await getAuthSession();
  if (!session || session.tenantId !== ref.id) return failure("Sessão expirada. Entre novamente.");

  const parsed = checkoutSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const data = parsed.data;

  /* Idempotência: a mesma chave (duplo clique/reenvio) devolve o pedido já criado. */
  if (data.idempotencyKey) {
    const existing = await findOrderByKey(ref.id, session.customerId, data.idempotencyKey);
    if (existing) return placed(afterOrderPath(existing));
  }

  // Dados frescos do banco (nunca do cache) para validar horário e pedido mínimo.
  const [tenant] = await db.select().from(tenants).where(eq(tenants.id, ref.id)).limit(1);
  if (!tenant) return failure("Loja não encontrada.");

  const settings = await loadStoreSettings(tenant.id);
  if (!settings) return failure("Loja não encontrada.");

  const status = getStoreStatus({
    openingHours: settings.openingHours,
    isOpenOverride: settings.isOpenOverride,
  });
  if (!status.isOpen) {
    return failure(
      status.reason === "MANUALLY_CLOSED"
        ? "A loja está fechada no momento."
        : "Estamos fora do horário de funcionamento.",
    );
  }

  const catalog = (await loadCatalog(tenant.id)).flatMap((c) => c.products);

  /* Frete por distância (vale o valor do servidor) + zona para tempo estimado e vínculo. */
  let zone: CatalogDeliveryZone | null = null;
  if (data.deliveryType === "DELIVERY") {
    /* Loja que escolheu "apenas retirada" na ativação nunca aceita entrega (o servidor decide, não o navegador). */
    if (await isPickupOnly(tenant.id)) return failure("Esta loja atende apenas retirada no balcão.");
    const area = deliveryAreaFor(isPassportBrand(tenant.slug), settings.deliveryRules);
    const quote = calculateDeliveryQuote(data.lat ?? NaN, data.lon ?? NaN, data.city ?? "", area);
    if (!quote.deliverable) return failure(quote.message);

    const zones = await loadDeliveryZones(tenant.id, { includeInactive: true });
    const base = resolveDeliveryZone(zones, data.neighborhood, OTHER_ZONE_NAME) ?? fallbackZoneFor(area, data.neighborhood, settings.estimatedDeliveryMinutes);
    if (!base) return failure("Não foi possível atender este endereço no momento.");
    zone = withQuotedFee(base, quote.feeCents);
  }

  /* Loja sem endereço físico não tem balcão: retirada é recusada aqui, não só escondida na tela. */
  if (data.deliveryType === "PICKUP" && settings.hasPhysicalAddress === false) return failure("Esta loja atende apenas por entrega.");

  /* Pagamento online só em loja com conta Asaas própria ativa. */
  if (isOnlinePaymentMethod(data.paymentMethod) && !(await isOnlinePaymentAvailable(tenant.id))) {
    return failure("Esta loja ainda não aceita pagamento online. Escolha pagar na entrega ou na retirada.");
  }

  /* Cupom: validado aqui (nunca confiamos no desconto do navegador). */
  let couponLookup: Extract<Awaited<ReturnType<typeof lookupCoupon>>, { ok: true }> | null = null;
  if (data.couponCode) {
    const found = await lookupCoupon(tenant.id, data.couponCode, session.customerId);
    if (!found.ok) return failure(found.error);
    couponLookup = found;
  }

  const calc = calculateCart({
    items: data.items,
    catalog,
    deliveryType: data.deliveryType,
    deliveryZone: zone,
    minOrderCents: effectiveMinOrderCents(tenant.minOrderCents),
    paymentMethod: data.paymentMethod,
    changeForCents: data.changeForCents,
    coupon: couponLookup?.coupon ?? null,
  });

  if (!calc.ok) return failure(calc.errors.map((e) => e.message).join(" "));

  /* Cliente da sessão (sem upsert por telefone: ninguém cria pedidos na conta de outra pessoa). */
  const [customer] = await db
    .select()
    .from(customers)
    .where(and(eq(customers.id, session.customerId), eq(customers.tenantId, tenant.id)))
    .limit(1);
  if (!customer || customer.phoneVerifiedAt === null || customer.name.trim().length < 2) {
    return failure("Valide seu WhatsApp e conclua seu cadastro (nome e CPF) antes de pedir.");
  }

  if (customer.isBlocked) return failure("Não foi possível concluir o pedido. Fale com a loja pelo WhatsApp.");

  /* Pagar na entrega não tem barreira de pagamento: teto de pedidos abertos por cliente. */
  if (!isOnlinePaymentMethod(data.paymentMethod)) {
    const limitError = await openOfflineOrdersLimitError(tenant.id, customer.id);
    if (limitError) return failure(limitError);
  }

  /* CPF/CNPJ informado no pedido vira dado do cadastro (uma vez só): não é pedido de novo depois. */
  const orderDocument = data.documentNumber ? onlyDigits(data.documentNumber) : "";
  if (!customer.documentNumber && (orderDocument.length === 11 || orderDocument.length === 14)) {
    await db
      .update(customers)
      .set({ documentNumber: orderDocument })
      .where(and(eq(customers.id, customer.id), eq(customers.tenantId, tenant.id)))
      .catch(() => undefined);
  }

  /* Endereço (snapshot imutável + reaproveitamento no cadastro do cliente). */
  let addressSnapshot: AddressSnapshot | null = null;
  if (data.deliveryType === "DELIVERY" && zone) {
    addressSnapshot = {
      neighborhood: zone.neighborhood,
      street: data.street ?? "",
      number: data.number ?? "",
      complement: data.complement ?? null,
      reference: data.reference ?? null,
      deliveryZoneId: zone.id || null,
      latitude: data.lat ?? null,
      longitude: data.lon ?? null,
      city: data.city ?? null,
      district: data.neighborhood ?? null,
      postalCode: data.postalCode ? onlyDigits(data.postalCode).slice(0, 8) : null,
    };

    const existingAddresses = await db
      .select({
        street: customerAddresses.street,
        number: customerAddresses.number,
        zoneId: customerAddresses.deliveryZoneId,
      })
      .from(customerAddresses)
      .where(and(eq(customerAddresses.tenantId, tenant.id), eq(customerAddresses.customerId, customer.id)));

    const alreadySaved = existingAddresses.some(
      (a) =>
        (a.zoneId ?? "") === zone!.id &&
        a.street.toLowerCase() === addressSnapshot!.street.toLowerCase() &&
        a.number.toLowerCase() === addressSnapshot!.number.toLowerCase(),
    );

    if (!alreadySaved) {
      await db.insert(customerAddresses).values({
        tenantId: tenant.id,
        customerId: customer.id,
        deliveryZoneId: zone.id || null,
        street: addressSnapshot.street,
        number: addressSnapshot.number,
        complement: addressSnapshot.complement,
        reference: addressSnapshot.reference,
      });
    }
  }

  /* Pedido + itens em lote atômico, com retry em conflito do order_number. */
  const initialStatus: OrderStatus =
    isOnlinePaymentMethod(data.paymentMethod) ? "AWAITING_PAYMENT" : settings.autoAcceptOrders ? "PREPARING" : "RECEIVED";
  let created: { orderId: string; orderNumber: number } | null = null;

  for (let attempt = 0; attempt < 5 && !created; attempt++) {
    const [row] = await db
      .select({ last: max(orders.orderNumber) })
      .from(orders)
      .where(eq(orders.tenantId, tenant.id));

    const orderNumber = (row?.last ?? 100) + 1;
    const orderId = crypto.randomUUID();
    const attribution = await resolveOrderAttribution({ channel: "site" });

    try {
      await db.batch([
        db.insert(orders).values({
          id: orderId,
          tenantId: tenant.id,
          customerId: customer.id,
          orderNumber,
          status: initialStatus,
          deliveryType: data.deliveryType,
          addressSnapshot,
          paymentMethod: data.paymentMethod,
          idempotencyKey: data.idempotencyKey ?? null,
          changeForCents: data.paymentMethod === "CASH" ? (data.changeForCents ?? null) : null,
          subtotalCents: calc.subtotalCents,
          deliveryFeeCents: calc.deliveryFeeCents,
          discountCents: calc.discountCents,
          couponId: couponLookup?.couponId ?? null,
          couponCode: couponLookup?.coupon.code ?? null,
          totalCents: calc.totalCents,
          notes: data.notes ?? null,
          documentNumber: data.documentNumber ? onlyDigits(data.documentNumber) : null,
          attribution,
        }),
        db.insert(orderItems).values(
          calc.lines.map((line) => ({
            tenantId: tenant.id,
            orderId,
            productId: line.productId,
            productNameSnapshot: line.productName,
            unitPriceCentsSnapshot: line.unitPriceCents,
            quantity: line.quantity,
            addonsSnapshot: line.addons.map((a) => ({
              addon_id: a.addonId,
              name: a.name,
              price_cents: a.price_cents,
              quantity: a.quantity,
            })),
            totalItemCents: line.totalItemCents,
          })),
        ),
      ]);
      created = { orderId, orderNumber };
      /* Pediu: o carrinho salvo (resgate) deixa de valer. */
      await deleteCartSnapshot(customer.id).catch(() => undefined);
      const { cancelPendingFollowupsOnOrder } = await import("@/infra/whatsapp/followups");
      await cancelPendingFollowupsOnOrder(tenant.id, customer.phone);
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      // Corrida de duplo clique: outra requisição já gravou o pedido com a mesma chave.
      if (data.idempotencyKey) {
        const existing = await findOrderByKey(tenant.id, customer.id, data.idempotencyKey);
        if (existing) return placed(afterOrderPath(existing));
      }
    }
  }

  if (!created) return failure("Não foi possível registrar o pedido. Tente novamente.");

  /* Corrida de cupom: pedidos simultâneos enxergam um ao outro; quem passa do limite perde o pedido (nunca o desconto). */
  if (couponLookup && !(await isCouponClaimWithinLimit(created.orderId))) {
    await db
      .update(orders)
      .set({ status: "CANCELED", cancelReason: "Cupom já utilizado em outro pedido.", updatedAt: new Date() })
      .where(eq(orders.id, created.orderId));
    return failure("Este cupom já foi utilizado.");
  }

  await recordTimelineEvent({
    orderId: created.orderId,
    type: "ORDER_CREATED",
    title: "Pedido criado",
    description: `Pedido #${created.orderNumber} criado no site.`,
    dedupeKey: `${created.orderId}:created`,
  });

  /* Saipos: nunca bloqueia nem falha a compra. PIX só é enviado após a confirmação do pagamento. */
  if (initialStatus !== "AWAITING_PAYMENT") {
    // Pagamento na entrega/retirada: o pedido já foi aceito, então o cupom é consumido agora.
    await consumeOrderCoupon(created.orderId).catch(() => undefined);
    const orderIdToSync = created.orderId;
    after(() => sendOrderToSaipos(orderIdToSync));
    after(() => sendPurchaseEvent(orderIdToSync));
  }

  if (isOnlinePaymentMethod(data.paymentMethod)) {
    /* Pix: a cobrança e o QR Code são gerados pela tela de pagamento (com o Asaas lento o checkout não fica travado). */
    return placed(`/pagamento/${created.orderId}`);
  }

  return placed("/meus-pedidos", { orderId: created.orderId, totalCents: calc.totalCents });
}

/* ------------------------------------------------------------------ */
/* Pedidos do cliente                                                  */
/* ------------------------------------------------------------------ */

async function loadCustomerOrders(tenantId: string, customerId: string): Promise<CustomerOrderView[]> {
  const orderRows = await db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      status: orders.status,
      deliveryType: orders.deliveryType,
      paymentMethod: orders.paymentMethod,
      subtotalCents: orders.subtotalCents,
      deliveryFeeCents: orders.deliveryFeeCents,
      totalCents: orders.totalCents,
      cancelReason: orders.cancelReason,
      createdAt: orders.createdAt,
      addressSnapshot: orders.addressSnapshot,
    })
    .from(orders)
    .where(and(eq(orders.tenantId, tenantId), eq(orders.customerId, customerId)))
    .orderBy(desc(orders.createdAt))
    .limit(100);

  if (orderRows.length === 0) return [];

  const itemRows = await db
    .select({
      orderId: orderItems.orderId,
      productId: orderItems.productId,
      productNameSnapshot: orderItems.productNameSnapshot,
      quantity: orderItems.quantity,
      unitPriceCentsSnapshot: orderItems.unitPriceCentsSnapshot,
      totalItemCents: orderItems.totalItemCents,
      addonsSnapshot: orderItems.addonsSnapshot,
    })
    .from(orderItems)
    .where(
      and(
        eq(orderItems.tenantId, tenantId),
        inArray(
          orderItems.orderId,
          orderRows.map((o) => o.id),
        ),
      ),
    );

  const itemsByOrder = new Map<string, CustomerOrderItemView[]>();
  for (const item of itemRows) {
    const list = itemsByOrder.get(item.orderId) ?? [];
    list.push({
      productId: item.productId,
      name: item.productNameSnapshot,
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCentsSnapshot,
      totalItemCents: item.totalItemCents,
      addons: item.addonsSnapshot,
    });
    itemsByOrder.set(item.orderId, list);
  }

  return orderRows.map((o) => ({
    id: o.id,
    orderNumber: o.orderNumber,
    status: o.status,
    deliveryType: o.deliveryType,
    paymentMethod: o.paymentMethod,
    subtotalCents: o.subtotalCents,
    deliveryFeeCents: o.deliveryFeeCents,
    totalCents: o.totalCents,
    cancelReason: o.cancelReason,
    createdAt: o.createdAt.toISOString(),
    items: itemsByOrder.get(o.id) ?? [],
    address: o.addressSnapshot ?? null,
  }));
}

/** Pedidos do cliente identificado pelo cookie `customer_token`. Retorna null se não houver sessão. */
/** Cliente da sessão para o checkout (null = precisa entrar). */
/** Último endereço de entrega com coordenadas (pedido anterior), no formato do seletor de endereços. */
export type CheckoutLastAddress = {
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  city: string;
  state: string;
  postalCode: string;
  lat: number;
  lon: number;
};

export async function getCheckoutCustomer(): Promise<{
  name: string;
  phone: string;
  needsRegistration: boolean;
  /** CPF/CNPJ (só dígitos) já salvo no cadastro ou em pedido anterior. */
  documentNumber: string | null;
  lastAddress: CheckoutLastAddress | null;
} | null> {
  const ref = await getTenantRef();
  if (!ref) return null;
  const session = await getAuthSession();
  if (!session || session.tenantId !== ref.id) return null;
  const [customer] = await db
    .select({
      name: customers.name,
      phone: customers.phone,
      documentNumber: customers.documentNumber,
    })
    .from(customers)
    .where(and(eq(customers.id, session.customerId), eq(customers.tenantId, ref.id)))
    .limit(1);
  if (!customer) return null;

  /* Pré-preenchimento: último endereço de entrega (com pino) e CPF do pedido mais recente que o tenha. */
  const recent = await db
    .select({ snapshot: orders.addressSnapshot, documentNumber: orders.documentNumber })
    .from(orders)
    .where(and(eq(orders.tenantId, ref.id), eq(orders.customerId, session.customerId)))
    .orderBy(desc(orders.createdAt))
    .limit(15);

  let lastAddress: CheckoutLastAddress | null = null;
  for (const row of recent) {
    const a = row.snapshot;
    if (a && typeof a.latitude === "number" && typeof a.longitude === "number" && a.street && a.number) {
      lastAddress = {
        street: a.street,
        number: a.number,
        complement: a.complement ?? "",
        neighborhood: a.district ?? a.neighborhood ?? "",
        city: a.city ?? "",
        state: "PR",
        postalCode: a.postalCode ?? "",
        lat: a.latitude,
        lon: a.longitude,
      };
      break;
    }
  }
  const documentNumber =
    customer.documentNumber ?? recent.find((r) => r.documentNumber)?.documentNumber ?? null;

  return {
    name: customer.name,
    phone: customer.phone,
    needsRegistration: !isProfileComplete(customer),
    documentNumber,
    lastAddress,
  };
}

export async function getCustomerOrders(): Promise<CustomerOrdersData | null> {
  const ref = await getTenantRef();
  if (!ref) return null;

  const session = await getAuthSession();
  if (!session || session.tenantId !== ref.id) return null;

  const [customer] = await db
    .select({
      id: customers.id,
      name: customers.name,
      phone: customers.phone,
      documentNumber: customers.documentNumber,
    })
    .from(customers)
    .where(and(eq(customers.id, session.customerId), eq(customers.tenantId, ref.id)))
    .limit(1);

  if (!customer) return null;

  // O cron é diário: pedidos online sem pagamento há 30+ min são expirados aqui, na hora de listar.
  await expireAbandonedOrders({ tenantId: ref.id, customerId: customer.id }).catch(() => undefined);

  /* Nunca derruba a página se as tabelas de milhas ainda não existem. */
  let miles: CustomerOrdersData["miles"] = null;
  try {
    const account = await getMilesAccount(ref.id, customer.id);
    const targets = [...account.rewards.map((r) => r.milesCost), account.config.cashbackMinMiles].filter(
      (cost) => cost > account.balance.available,
    );
    miles = {
      enabled: account.config.enabled,
      available: account.balance.available,
      milesPerReal: account.config.milesPerReal,
      nextTarget: targets.length > 0 ? Math.min(...targets) : null,
      cashbackCents: cashbackDiscountCents(account.balance.available, account.config.cashbackMilesPerReal),
    };
  } catch {
    miles = null;
  }

  return {
    customerName: customer.name,
    /* A área do cliente só exige o nome: o CPF é pedido (uma vez) no pagamento online, não aqui. */
    needsRegistration: customer.name.trim().length < 2,
    customerPhone: customer.phone,
    orders: await loadCustomerOrders(ref.id, customer.id),
    miles,
  };
}

/**
 * Cliente cancela um pedido online que ainda não foi pago (AWAITING_PAYMENT). Depois que o pedido vai
 * para a chapa (ou se for pagamento na entrega/retirada) não há cancelamento por aqui.
 */
export async function cancelCustomerOrder(orderId: unknown): Promise<ActionResult<{ orderNumber: number }>> {
  if (typeof orderId !== "string" || !/^[0-9a-f-]{36}$/i.test(orderId)) return failure("Pedido inválido.");
  const session = await getAuthSession();
  if (!session) return failure("Sessão expirada. Entre novamente.");

  const [order] = await db
    .select({ id: orders.id, orderNumber: orders.orderNumber, status: orders.status, paymentMethod: orders.paymentMethod })
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.customerId, session.customerId), eq(orders.tenantId, session.tenantId)))
    .limit(1);
  if (!order) return failure("Pedido não encontrado.");
  if (order.status === "CANCELED") return success({ orderNumber: order.orderNumber });
  if (order.status !== "AWAITING_PAYMENT" || !isOnlinePaymentMethod(order.paymentMethod)) {
    return failure("Este pedido não pode mais ser cancelado por aqui. Fale com a gente no WhatsApp.");
  }

  // A cobrança é invalidada no Asaas ANTES: se acabou de ser paga, o pedido segue (webhook/settle).
  try {
    const { blocked } = await cancelPendingCharges(order.id);
    if (blocked === "PAID") return failure("O pagamento acabou de ser confirmado, então o pedido não pode ser cancelado.");
    if (blocked) return failure("Não consegui confirmar a cobrança agora. Tente novamente em instantes.");
  } catch {
    return failure("Não foi possível cancelar agora. Tente novamente em instantes.");
  }

  const canceled = await db
    .update(orders)
    .set({ status: "CANCELED", cancelReason: "Cancelado pelo cliente antes do pagamento.", updatedAt: new Date() })
    .where(and(eq(orders.id, order.id), eq(orders.status, "AWAITING_PAYMENT")))
    .returning({ id: orders.id });
  if (canceled.length === 0) return failure("O pedido mudou de status. Atualize a página.");

  await recordTimelineEvent({
    orderId: order.id,
    type: "ORDER_CANCELED",
    title: "Pedido cancelado",
    description: "Cancelado pelo cliente antes do pagamento.",
    dedupeKey: `${order.id}:canceled`,
  }).catch(() => undefined);

  return success({ orderNumber: order.orderNumber });
}


/** Altera o nome do perfil. O telefone é imutável (identidade do cliente); o CPF só é pedido quando falta. */
export async function updateCustomerName(input: unknown): Promise<ActionResult<{ name: string }>> {
  const parsed = nameInput.safeParse(input);
  if (!parsed.success) return failure(parsed.error.issues[0]?.message ?? "Nome inválido.");
  const session = await getAuthSession();
  if (!session) return failure("Sessão expirada. Entre novamente.");
  const limit = await checkRateLimit({
    identifier: session.customerId,
    route: "update-name",
    limit: 10,
    windowSeconds: 600,
  });
  if (!limit.allowed) return failure("Muitas alterações. Tente novamente em alguns minutos.");
  const updated = await db
    .update(customers)
    .set({ name: parsed.data })
    .where(and(eq(customers.id, session.customerId), eq(customers.tenantId, session.tenantId)))
    .returning({ name: customers.name });
  if (updated.length === 0) return failure("Cadastro não encontrado.");
  return success({ name: updated[0].name });
}

/** Confere o cupom para o checkout (o desconto real é recalculado no servidor ao criar o pedido). */
export async function validateCoupon(
  code: unknown,
): Promise<
  | { ok: true; coupon: CartCoupon }
  | { ok: false; error: string }
> {
  const session = await getAuthSession();
  if (!session) return { ok: false, error: "Sessão expirada. Entre novamente." };
  const limit = await checkRateLimit({
    identifier: session.customerId,
    route: "coupon",
    limit: 15,
    windowSeconds: 600,
  });
  if (!limit.allowed) return { ok: false, error: "Muitas tentativas. Aguarde um pouco." };
  if (typeof code !== "string") return { ok: false, error: "Informe o código do cupom." };
  const found = await lookupCoupon(session.tenantId, code, session.customerId);
  return found.ok ? { ok: true, coupon: found.coupon } : found;
}

const cartSnapshotSchema = z
  .array(
    z.object({
      productId: z.string().uuid(),
      quantity: z.number().int().min(1).max(50),
      addons: z.array(z.object({ addonId: z.string().uuid(), quantity: z.number().int().min(1).max(20) })).max(40).default([]),
      note: z.string().trim().max(140).nullish(),
    }),
  )
  .min(1)
  .max(50);

/**
 * Grava o carrinho do checkout para o resgate de carrinho abandonado. Só para cliente com sessão E WhatsApp validado
 * (visitante ou número não validado não salva nada). Os nomes vêm do banco, nunca do navegador. Retorna se salvou.
 */
async function snapshotCart(session: { customerId: string; tenantId: string }, raw: unknown): Promise<boolean> {
  const parsed = cartSnapshotSchema.safeParse(raw);
  if (!parsed.success) return false;
  const [customer] = await db
    .select({ phoneVerifiedAt: customers.phoneVerifiedAt })
    .from(customers)
    .where(and(eq(customers.id, session.customerId), eq(customers.tenantId, session.tenantId)))
    .limit(1);
  if (!customer?.phoneVerifiedAt) return false;
  const rows = await db
    .select({ id: products.id, name: products.name })
    .from(products)
    .where(and(eq(products.tenantId, session.tenantId), inArray(products.id, [...new Set(parsed.data.map((i) => i.productId))])));
  const names = new Map(rows.map((r) => [r.id, r.name]));
  const items = parsed.data.flatMap((i) => {
    const name = names.get(i.productId);
    return name ? [{ productId: i.productId, name, quantity: i.quantity, addons: i.addons, note: i.note ?? null }] : [];
  });
  if (items.length === 0) return false;
  await saveCartSnapshot(session.tenantId, session.customerId, items);
  return true;
}

/**
 * Cliente logado chegou ao checkout com itens: guarda o carrinho como ele está e agenda o lembrete de carrinho
 * abandonado no WhatsApp (se a recuperação está ligada). Silencioso: nunca atrapalha o checkout.
 */
export async function registerCartIntent(rawItems?: unknown): Promise<void> {
  try {
    const session = await getAuthSession();
    if (!session) return;
    const limit = await checkRateLimit({ identifier: session.customerId, route: "cart-intent", limit: 10, windowSeconds: 3600 });
    if (!limit.allowed) return;
    await snapshotCart(session, rawItems);
    const { enqueueAbandonedCartFollowup } = await import("@/infra/whatsapp/followups");
    await enqueueAbandonedCartFollowup(session.tenantId, session.phone);
  } catch {
    /* lembrete é um extra */
  }
}

/** O cliente mexeu no carrinho dentro do checkout: mantém o carrinho salvo igual ao que ele deixou. */
export async function syncCartSnapshot(rawItems: unknown): Promise<void> {
  try {
    const session = await getAuthSession();
    if (!session) return;
    const limit = await checkRateLimit({ identifier: session.customerId, route: "cart-sync", limit: 60, windowSeconds: 3600 });
    if (!limit.allowed) return;
    await snapshotCart(session, rawItems);
  } catch {
    /* extra */
  }
}
