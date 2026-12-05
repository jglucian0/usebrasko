import type { StoredTenantSeo } from "../../core/seo/tenant-seo";
import { relations, sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { ReceiptItem } from "@/core/fiscal/receipt-approval";
import type { AccountNature, DreGroup, EntrySourceType, EntryStatus, FinancePaymentMethod } from "@/core/finance/chart-of-accounts";
import type { BaseUnit } from "@/core/inventory/units";
import type { FiscalStatus } from "@/core/fiscal/provider";
import type { ReconciliationStatus } from "@/core/banking/schemas";
import type { FinanceSettings } from "@/core/finance/ledger-rules";
import type { BotMessages } from "@/core/store/bot-messages";
import type { KnowledgeEntry } from "@/core/store/bot-knowledge";
import type { BotPersona } from "@/core/store/bot-persona";
import type { PrintSettings } from "@/core/store/print-settings";
import type { DineInSettings } from "@/core/store/dine-in-settings";
import type { StoredAssistant } from "@/core/onboarding/assistant";
import type { OnboardingState } from "@/core/onboarding/wizard";
import type { StoredModules } from "@/core/store/modules";
import type { AdReferral, Attribution } from "@/lib/attribution";

/* ------------------------------------------------------------------ */
/* Tipos auxiliares (JSONB)                                            */
/* ------------------------------------------------------------------ */

export type DayOpeningHours = {
  enabled: boolean;
  open: string; // "HH:mm"
  close: string; // "HH:mm"
};

/** Chaves "0" (domingo) a "6" (sábado). */
export type OpeningHours = Record<"0" | "1" | "2" | "3" | "4" | "5" | "6", DayOpeningHours>;

/** Faixa de frete por distância: vale até `maxKm` (a faixa começa onde a anterior termina). */
export type DeliveryBand = {
  maxKm: number;
  feeCents: number;
};

/** Regras de cobertura por raio a partir do endereço base da loja. */
export type DeliveryRules = {
  restrictToCity: boolean;
  city: string;
  maxRadiusKm: number;
  baseAddress: string;
  /** Ponto exato da loja (marcado no mapa em Config → Entregas). Nulo/ausente = usa o ponto padrão do código. */
  baseLatitude?: number | null;
  baseLongitude?: number | null;
  bands: DeliveryBand[];
};

export type AddressSnapshot = {
  neighborhood: string;
  street: string;
  number: string;
  complement: string | null;
  reference: string | null;
  deliveryZoneId: string | null;
  /** Pino confirmado pelo cliente no mapa (ausente em pedidos antigos/manuais). */
  latitude?: number | null;
  longitude?: number | null;
  /** Dados reais do endereço geocodificado (o campo neighborhood guarda o nome da zona de frete). */
  city?: string | null;
  district?: string | null;
  postalCode?: string | null;
};

export type SaiposSyncStatus = "PENDING" | "SYNCED" | "FAILED" | "DISABLED";
export type FinancialAlertType = "REFUNDED" | "CHARGEBACK";
export type SaiposCancelStatus = "NOT_APPLICABLE" | "CANCELLED" | "MANUAL_ACTION_REQUIRED" | "RECONCILED";

export type OrderItemAddonSnapshot = {
  /** Id do adicional no cardápio (usado para resolver o saiposCode). Ausente em pedidos antigos. */
  addon_id?: string;
  name: string;
  price_cents: number;
  quantity: number;
};

/* ------------------------------------------------------------------ */
/* Enums                                                               */
/* ------------------------------------------------------------------ */

export const adminRoleEnum = pgEnum("admin_role", ["OWNER", "KITCHEN"]);

export const orderStatusEnum = pgEnum("order_status", [
  "AWAITING_PAYMENT",
  "RECEIVED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "READY_FOR_PICKUP",
  "DELIVERED",
  "CANCELED",
]);

export const deliveryTypeEnum = pgEnum("delivery_type", ["DELIVERY", "PICKUP", "DINE_IN"]);

export const paymentMethodEnum = pgEnum("payment_method", [
  "PIX",
  "CREDIT_CARD",
  "CARD_ON_DELIVERY",
  "CASH",
]);

/* ------------------------------------------------------------------ */
/* 1. tenants                                                          */
/* ------------------------------------------------------------------ */

export const tenants = pgTable(
  "tenants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    customDomain: text("custom_domain"),
    phoneWhatsapp: text("phone_whatsapp"),
    logoUrl: text("logo_url"),
    /** Logo do PAINEL (menu lateral), separado do logo do cardápio; nulo = o painel usa o logo do cardápio. */
    panelLogoUrl: text("panel_logo_url"),
    /** Vitrine: @ do Instagram e textos do hero. `hero_theme` nulo = hero original (PASSPORT_TRAVEL); STANDARD_SHOWCASE = vitrine nova. */
    instagramHandle: text("instagram_handle"),
    heroTheme: text("hero_theme"),
    heroBadgeText: text("hero_badge_text"),
    heroTitle: text("hero_title"),
    heroSubtitle: text("hero_subtitle"),
    /** Tema visual do SITE DO CLIENTE da loja ({accent, dark, ink?, accentDeep?}, core/brand/store-theme.ts); nulo = visual padrão. */
    theme: jsonb("theme"),
    /** Plano "marca própria": painel, login, erro e apps da equipe com o nome da loja (sem Brasko). O cardápio é sempre da loja. */
    whiteLabel: boolean("white_label").notNull().default(false),
    /** SUSPENDED = cardápio visível e fechado, sem pedidos nem mensagens (ver `infra/tenant/suspension.ts`). */
    status: text("status").$type<"ACTIVE" | "SUSPENDED">().notNull().default("ACTIVE"),
    suspendedAt: timestamp("suspended_at", { withTimezone: true }),
    suspensionReason: text("suspension_reason"),
    primaryColor: text("primary_color").notNull().default("#f5a623"),
    /** Programa de fidelidade governado pela plataforma (core/loyalty/program.ts); o dono da loja só lê. */
    loyaltyProgramName: text("loyalty_program_name").notNull().default("Pontos"),
    loyaltyUnitLabel: text("loyalty_unit_label").notNull().default("pontos"),
    /** POINTS | CASHBACK | BOTH */
    loyaltyMode: text("loyalty_mode").notNull().default("CASHBACK"),
    /** star | coins | gift | plane (avião só no tema viagem) */
    loyaltyIcon: text("loyalty_icon").notNull().default("coins"),
    /** Nicho (HAMBURGUERIA | PIZZARIA | RESTAURANTE | CAFETERIA): vocabulário dos textos padrão do bot. Definido pelo operador. */
    niche: text("niche").notNull().default("HAMBURGUERIA"),
    /** Tema da área do cliente (STANDARD | PASSPORT_TRAVEL), definido pelo operador (core/customer/portal.ts). */
    customerPortalTheme: text("customer_portal_theme").notNull().default("STANDARD"),
    /** Coleção de carimbos na área do cliente (só no tema de viagem). */
    enableStampsCollection: boolean("enable_stamps_collection").notNull().default(false),
    minOrderCents: integer("min_order_cents").notNull().default(0),
    isManuallyClosed: boolean("is_manually_closed").notNull().default(false),
    openingHours: jsonb("opening_hours").$type<OpeningHours>().notNull(),
    /** SEO opcional definido pelo operador (core/seo/tenant-seo.ts); nulo = gerado do cadastro e indexável. */
    seo: jsonb("seo").$type<StoredTenantSeo>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("tenants_slug_uq").on(t.slug),
    uniqueIndex("tenants_custom_domain_uq").on(t.customDomain),
  ],
);

/* ------------------------------------------------------------------ */
/* 1a. tenant_domains: endereços que levam a uma loja                  */
/* ------------------------------------------------------------------ */

export type TenantDomainKind = "STOREFRONT" | "PANEL";

/**
 * Endereços próprios de uma loja (domínio do cliente, ou hosts avulsos). O subdomínio da plataforma
 * ({slug}.dominio-base) NÃO precisa de linha aqui: o slug basta. `host` é único no sistema todo.
 * STOREFRONT = cardápio e site; PANEL = painel na marca da própria loja (plano de marca própria).
 */
export const tenantDomains = pgTable(
  "tenant_domains",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    host: text("host").notNull(),
    kind: text("kind").$type<TenantDomainKind>().notNull().default("STOREFRONT"),
    isPrimary: boolean("is_primary").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("tenant_domains_host_uq").on(t.host), index("tenant_domains_tenant_idx").on(t.tenantId)],
);

/* ------------------------------------------------------------------ */
/* 1b. store_settings (1 registro por tenant)                          */
/* ------------------------------------------------------------------ */

export const storeSettings = pgTable(
  "store_settings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    /** true = aberta à força; false = fechada à força; null = segue o horário. */
    isOpenOverride: boolean("is_open_override"),
    autoAcceptOrders: boolean("auto_accept_orders").notNull().default(false),
    estimatedDeliveryMinutes: integer("estimated_delivery_minutes").notNull().default(40),
    openingHours: jsonb("opening_hours").$type<OpeningHours>().notNull(),
    /** Endereço físico da loja (exibição). */
    address: text("address"),
    /** Atende/retira em endereço físico? false = só delivery: o endereço fica interno (frete) e não aparece em público. */
    hasPhysicalAddress: boolean("has_physical_address").notNull().default(true),
    /** Cobertura/faixas de frete por raio; nulo = padrão de `DEFAULT_DELIVERY_RULES`. */
    deliveryRules: jsonb("delivery_rules").$type<DeliveryRules>(),
    /** Mensagens automáticas do bot (textos e atrasos); nulo = padrões de `DEFAULT_BOT_MESSAGES`. */
    botMessages: jsonb("bot_messages").$type<Partial<BotMessages>>(),
    /** Base de conhecimento da Malu (perguntas e respostas escritas pela loja); nulo = vazia. */
    botKnowledge: jsonb("bot_knowledge").$type<KnowledgeEntry[]>(),
    /** Personalidade da atendente (estilo, tom, emojis, texto livre); nulo = padrão de `DEFAULT_PERSONA`. */
    botPersona: jsonb("bot_persona").$type<Partial<BotPersona>>(),
    /** Impressão automática de comandas (modo, papel, vias); nulo = desligada com os padrões. */
    printSettings: jsonb("print_settings").$type<Partial<PrintSettings>>(),
    /** Salão (mesas, QR, garçons); nulo = desligado com os padrões de `DEFAULT_DINE_IN_SETTINGS`. */
    dineInSettings: jsonb("dine_in_settings").$type<Partial<DineInSettings>>(),
    /** Módulos opcionais do painel (marketing, gestão avançada); nulo = só o núcleo. O salão fica em `dineInSettings.enabled`. */
    modules: jsonb("modules").$type<StoredModules>(),
    /** Página de links (/links): foto e lista de links editáveis; nulo = links automáticos da loja. */
    linksPage: jsonb("links_page"),
    /** Ativação guiada (`/admin/ativacao`): estado e escolhas; nulo = loja nova com ativação pendente. */
    onboarding: jsonb("onboarding").$type<Partial<OnboardingState>>(),
    /** Identidade da assistente do painel (nome e avatar); nulo = Malu. */
    assistant: jsonb("assistant").$type<StoredAssistant>(),
    /** WhatsApp do dono: só ele manda foto de notinha de compra para virar rascunho de estoque/DRE. */
    ownerPhone: text("owner_phone"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [uniqueIndex("store_settings_tenant_uq").on(t.tenantId)],
);

/* ------------------------------------------------------------------ */
/* 2. admin_users                                                      */
/* ------------------------------------------------------------------ */

export const adminUsers = pgTable(
  "admin_users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    role: adminRoleEnum("role").notNull().default("KITCHEN"),
    /** Acesso desativado = não entra nem opera (sessões existentes caem). */
    isActive: boolean("is_active").notNull().default(true),
    /** Foto de perfil (URL pública no R2); nulo = só a inicial do nome. */
    avatarUrl: text("avatar_url"),
    /** Telefone/WhatsApp do usuário (só dígitos, com DDD); opcional. */
    phone: text("phone"),
    /** Versão da sessão: o JWT carrega este número; incrementar revoga todos os tokens emitidos antes. */
    tokenVersion: integer("token_version").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("admin_users_tenant_idx").on(t.tenantId),
    uniqueIndex("admin_users_tenant_email_uq").on(t.tenantId, t.email),
    uniqueIndex("admin_users_email_ci_uq").on(sql`lower(${t.email})`),
  ],
);

/* ------------------------------------------------------------------ */
/* 3. categories                                                       */
/* ------------------------------------------------------------------ */

export const categories = pgTable(
  "categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (t) => [index("categories_tenant_idx").on(t.tenantId, t.sortOrder)],
);

/* ------------------------------------------------------------------ */
/* 4. products                                                         */
/* ------------------------------------------------------------------ */

export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    priceCents: integer("price_cents").notNull(),
    imageUrl: text("image_url"),
    isAvailable: boolean("is_available").notNull().default(true),
    isFeatured: boolean("is_featured").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    /** Código PDV do produto no Saipos (opcional). */
    saiposCode: text("saipos_code"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (t) => [
    index("products_tenant_idx").on(t.tenantId),
    index("products_category_idx").on(t.categoryId, t.sortOrder),
  ],
);

/* ------------------------------------------------------------------ */
/* 5. addon_groups                                                     */
/* ------------------------------------------------------------------ */

export const addonGroups = pgTable(
  "addon_groups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    minSelections: integer("min_selections").notNull().default(0),
    maxSelections: integer("max_selections").notNull().default(1),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [
    index("addon_groups_tenant_idx").on(t.tenantId),
    index("addon_groups_product_idx").on(t.productId, t.sortOrder),
  ],
);

/* ------------------------------------------------------------------ */
/* 6. addons                                                           */
/* ------------------------------------------------------------------ */

export const addons = pgTable(
  "addons",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    addonGroupId: uuid("addon_group_id")
      .notNull()
      .references(() => addonGroups.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    priceCents: integer("price_cents").notNull().default(0),
    /** Quantidade máxima deste adicional por item (o grupo ainda limita o total). */
    maxQuantity: integer("max_quantity").notNull().default(1),
    isAvailable: boolean("is_available").notNull().default(true),
    /** Código PDV do adicional no Saipos (opcional). */
    saiposCode: text("saipos_code"),
  },
  (t) => [
    index("addons_tenant_idx").on(t.tenantId),
    index("addons_group_idx").on(t.addonGroupId),
  ],
);

/* ------------------------------------------------------------------ */
/* 7. delivery_zones                                                   */
/* ------------------------------------------------------------------ */

export const deliveryZones = pgTable(
  "delivery_zones",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    neighborhood: text("neighborhood").notNull(),
    feeCents: integer("fee_cents").notNull().default(0),
    estimatedMinutes: integer("estimated_minutes").notNull().default(40),
    isActive: boolean("is_active").notNull().default(true),
  },
  (t) => [index("delivery_zones_tenant_idx").on(t.tenantId)],
);

/* ------------------------------------------------------------------ */
/* 8. customers                                                        */
/* ------------------------------------------------------------------ */

export const customers = pgTable(
  "customers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** Apenas dígitos. */
    phone: text("phone").notNull(),
    /** Preenchido quando o WhatsApp foi validado e o cadastro concluído (validação única). */
    phoneVerifiedAt: timestamp("phone_verified_at", { withTimezone: true }),
    /** E-mail de recuperação de senha (minúsculo). */
    email: text("email"),
    /** Id do cliente no Asaas (cus_xxx): reaproveitado para não duplicar cadastro a cada pedido. */
    asaasCustomerId: text("asaas_customer_id"),
    /** CPF (só dígitos), coletado no cadastro pós-pagamento do WhatsApp. Dado pessoal: nunca logar. */
    documentNumber: text("document_number"),
    /** Hash bcrypt da senha; nulo enquanto o cadastro não foi concluído. */
    passwordHash: text("password_hash"),
    /** Senhas erradas consecutivas; zera ao acertar ou ao bloquear. */
    failedLoginAttempts: integer("failed_login_attempts").notNull().default(0),
    /** Login bloqueado até este instante (anti-brute force). */
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    /** Observação interna da equipe (CRM); nunca aparece para o cliente. */
    internalNote: text("internal_note"),
    /** Cliente bloqueado pela loja: não consegue fazer novos pedidos. */
    isBlocked: boolean("is_blocked").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("customers_tenant_idx").on(t.tenantId),
    uniqueIndex("customers_tenant_phone_uq").on(t.tenantId, t.phone),
    uniqueIndex("customers_tenant_email_uq").on(t.tenantId, t.email),
  ],
);

/* ------------------------------------------------------------------ */
/* 8-s. sessions (sessões revogáveis; só o hash SHA-256 do token)       */
/* ------------------------------------------------------------------ */

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    userAgent: text("user_agent"),
    ipAddress: text("ip_address"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("sessions_token_hash_uq").on(t.tokenHash),
    index("sessions_user_idx").on(t.userId),
  ],
);

/* ------------------------------------------------------------------ */
/* 8-r. rate_limits (janela fixa por chave "rota:ip")                   */
/* ------------------------------------------------------------------ */

export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text("key").primaryKey(),
    count: integer("count").notNull(),
    resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
  },
  (t) => [index("rate_limits_reset_idx").on(t.resetAt)],
);

/* ------------------------------------------------------------------ */
/* 8a. password_resets (código de 6 dígitos por e-mail, 15 min)        */
/* ------------------------------------------------------------------ */

export const passwordResets = pgTable(
  "password_resets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    /** HMAC-SHA256 do código (nunca o código em claro). */
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    /** Tentativas erradas; o código é descartado ao atingir o limite. */
    attempts: integer("attempts").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("password_resets_customer_idx").on(t.customerId, t.createdAt)],
);

/* ------------------------------------------------------------------ */
/* 8b. whatsapp_otps (login sem senha)                                 */
/* ------------------------------------------------------------------ */

export const whatsappOtps = pgTable(
  "whatsapp_otps",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Padrão internacional, apenas dígitos. */
    phone: text("phone").notNull(),
    /** Código de embarque único (ex: PASS-4829), enviado pelo cliente via wa.me. */
    code: text("code").notNull(),
    verified: boolean("verified").notNull().default(false),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("whatsapp_otps_phone_idx").on(t.phone, t.createdAt),
    uniqueIndex("whatsapp_otps_code_uq").on(t.code),
  ],
);

/* ------------------------------------------------------------------ */
/* 9. customer_addresses                                             */
/* ------------------------------------------------------------------ */

export const customerAddresses = pgTable(
  "customer_addresses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    deliveryZoneId: uuid("delivery_zone_id").references(() => deliveryZones.id, {
      onDelete: "set null",
    }),
    street: text("street").notNull(),
    number: text("number").notNull(),
    complement: text("complement"),
    reference: text("reference"),
  },
  (t) => [
    index("customer_addresses_tenant_idx").on(t.tenantId),
    index("customer_addresses_customer_idx").on(t.customerId),
  ],
);

/* ------------------------------------------------------------------ */
/* 10. orders                                                          */
/* ------------------------------------------------------------------ */

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "restrict" }),
    /** Sequencial legível por tenant (ex: 101). Exibido como "#101". */
    orderNumber: integer("order_number").notNull(),
    status: orderStatusEnum("status").notNull().default("RECEIVED"),
    deliveryType: deliveryTypeEnum("delivery_type").notNull(),
    /** Imutável após criação. Nulo para PICKUP. */
    addressSnapshot: jsonb("address_snapshot").$type<AddressSnapshot>(),
    paymentMethod: paymentMethodEnum("payment_method").notNull(),
    changeForCents: integer("change_for_cents"),
    subtotalCents: integer("subtotal_cents").notNull(),
    deliveryFeeCents: integer("delivery_fee_cents").notNull().default(0),
    /** Cupom aplicado só sobre os itens (nunca sobre a taxa). total = subtotal - desconto + taxa. */
    discountCents: integer("discount_cents").notNull().default(0),
    couponId: uuid("coupon_id"),
    couponCode: text("coupon_code"),
    /** Preenchido quando o cupom foi consumido (pagamento confirmado): garante consumo único. */
    couponConsumedAt: timestamp("coupon_consumed_at", { withTimezone: true }),
    totalCents: integer("total_cents").notNull(),
    notes: text("notes"),
    /** CPF (11) ou CNPJ (14) na nota fiscal, só dígitos. Opcional. */
    documentNumber: text("document_number"),
    /** Origem do pedido (UTM, anúncio, canal). Ver src/lib/attribution.ts. */
    attribution: jsonb("attribution").$type<Attribution>(),
    cancelReason: text("cancel_reason"),
    /** Chave gerada no checkout: impede pedido duplicado por duplo clique/reenvio (única por tenant). */
    idempotencyKey: text("idempotency_key"),
    /** Integração Saipos: id do pedido no Saipos, estado do envio e último erro. */
    saiposOrderId: text("saipos_order_id"),
    saiposSyncStatus: text("saipos_sync_status")
      .$type<SaiposSyncStatus>()
      .notNull()
      .default("PENDING"),
    saiposLastError: text("saipos_last_error"),
    /** Entregador próprio que pegou a entrega (nulo = ainda disponível) e quando. */
    courierId: uuid("courier_id").references(() => couriers.id, { onDelete: "set null" }),
    courierClaimedAt: timestamp("courier_claimed_at", { withTimezone: true }),
    /** Acerto do entregador: quando a loja marcou esta entrega como acertada (nulo = pendente). */
    courierSettledAt: timestamp("courier_settled_at", { withTimezone: true }),
    /** Ocorrência na rua (cliente ausente, endereço não localizado...) e quando. */
    deliveryIssue: text("delivery_issue"),
    deliveryIssueAt: timestamp("delivery_issue_at", { withTimezone: true }),
    /** Comanda impressa automaticamente: quando e por quê (ALL, SAIPOS_FAILED...). Garante uma impressão só. */
    printedAt: timestamp("printed_at", { withTimezone: true }),
    printReason: text("print_reason"),
    /** Salão: conta (sessão) à qual o pedido pertence, nome da mesa no momento do pedido, garçom e origem. */
    tableSessionId: uuid("table_session_id").references(() => tableSessions.id, { onDelete: "set null" }),
    tableLabel: text("table_label"),
    waiterId: uuid("waiter_id").references(() => waiters.id, { onDelete: "set null" }),
    origin: text("origin").$type<OrderOrigin>(),
    /** Quando a comissão deste pedido (garçom) foi acertada com o dono. */
    waiterSettledAt: timestamp("waiter_settled_at", { withTimezone: true }),
    saiposSyncedAt: timestamp("saipos_synced_at", { withTimezone: true }),
    /** Envio em andamento: enquanto recente, nenhum outro processo manda este pedido ao PDV. */
    saiposClaimedAt: timestamp("saipos_claimed_at", { withTimezone: true }),
    /** Estorno/chargeback após a aprovação do pagamento (nulo = nenhum). */
    financialAlertType: text("financial_alert_type").$type<FinancialAlertType>(),
    /** Conciliação com o PDV Saipos após estorno/chargeback. */
    saiposCancelStatus: text("saipos_cancel_status")
      .$type<SaiposCancelStatus>()
      .notNull()
      .default("NOT_APPLICABLE"),
    reconciledAt: timestamp("reconciled_at", { withTimezone: true }),
    /** Nome do OWNER que confirmou o ajuste manual no Saipos. */
    reconciledBy: text("reconciled_by"),
    /** Avaliação pós-entrega (WhatsApp): quando o pedido foi enviado ao cliente, a nota (1–5) e quando ele respondeu. */
    ratingRequestedAt: timestamp("rating_requested_at", { withTimezone: true }),
    rating: integer("rating"),
    ratedAt: timestamp("rated_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("orders_tenant_idx").on(t.tenantId),
    index("orders_tenant_saipos_cancel_idx").on(t.tenantId, t.saiposCancelStatus),
    uniqueIndex("orders_tenant_number_uq").on(t.tenantId, t.orderNumber),
    index("orders_tenant_status_idx").on(t.tenantId, t.status),
    index("orders_tenant_updated_idx").on(t.tenantId, t.updatedAt),
    index("orders_saipos_order_idx").on(t.saiposOrderId),
    index("orders_customer_idx").on(t.customerId, t.createdAt),
    uniqueIndex("orders_tenant_idempotency_uq").on(t.tenantId, t.idempotencyKey),
  ],
);

/* ------------------------------------------------------------------ */
/* 11. order_items                                                     */
/* ------------------------------------------------------------------ */

export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    productId: uuid("product_id").references(() => products.id, { onDelete: "set null" }),
    productNameSnapshot: text("product_name_snapshot").notNull(),
    unitPriceCentsSnapshot: integer("unit_price_cents_snapshot").notNull(),
    quantity: integer("quantity").notNull(),
    addonsSnapshot: jsonb("addons_snapshot")
      .$type<OrderItemAddonSnapshot[]>()
      .notNull()
      .default([]),
    totalItemCents: integer("total_item_cents").notNull(),
  },
  (t) => [
    index("order_items_tenant_idx").on(t.tenantId),
    index("order_items_order_idx").on(t.orderId),
  ],
);

/* ------------------------------------------------------------------ */
/* Relações                                                            */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* admin_password_resets: recuperação de senha do painel (e-mail)      */
/* ------------------------------------------------------------------ */

export const adminPasswordResets = pgTable(
  "admin_password_resets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    adminUserId: uuid("admin_user_id")
      .notNull()
      .references(() => adminUsers.id, { onDelete: "cascade" }),
    /** HMAC-SHA256 do código (nunca o código em claro). */
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    /** Tentativas erradas; o código é descartado ao atingir o limite. */
    attempts: integer("attempts").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("admin_password_resets_user_idx").on(t.adminUserId, t.createdAt)],
);

export const tenantsRelations = relations(tenants, ({ many }) => ({
  adminUsers: many(adminUsers),
  categories: many(categories),
  products: many(products),
  deliveryZones: many(deliveryZones),
  customers: many(customers),
  orders: many(orders),
}));

export const adminUsersRelations = relations(adminUsers, ({ one }) => ({
  tenant: one(tenants, { fields: [adminUsers.tenantId], references: [tenants.id] }),
}));

export const categoriesRelations = relations(categories, ({ one, many }) => ({
  tenant: one(tenants, { fields: [categories.tenantId], references: [tenants.id] }),
  products: many(products),
}));

export const productsRelations = relations(products, ({ one, many }) => ({
  tenant: one(tenants, { fields: [products.tenantId], references: [tenants.id] }),
  category: one(categories, { fields: [products.categoryId], references: [categories.id] }),
  addonGroups: many(addonGroups),
}));

export const addonGroupsRelations = relations(addonGroups, ({ one, many }) => ({
  product: one(products, { fields: [addonGroups.productId], references: [products.id] }),
  addons: many(addons),
}));

export const addonsRelations = relations(addons, ({ one }) => ({
  group: one(addonGroups, { fields: [addons.addonGroupId], references: [addonGroups.id] }),
}));

export const deliveryZonesRelations = relations(deliveryZones, ({ one }) => ({
  tenant: one(tenants, { fields: [deliveryZones.tenantId], references: [tenants.id] }),
}));

export const customersRelations = relations(customers, ({ one, many }) => ({
  tenant: one(tenants, { fields: [customers.tenantId], references: [tenants.id] }),
  addresses: many(customerAddresses),
  orders: many(orders),
}));

export const customerAddressesRelations = relations(customerAddresses, ({ one }) => ({
  customer: one(customers, {
    fields: [customerAddresses.customerId],
    references: [customers.id],
  }),
  deliveryZone: one(deliveryZones, {
    fields: [customerAddresses.deliveryZoneId],
    references: [deliveryZones.id],
  }),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  tenant: one(tenants, { fields: [orders.tenantId], references: [tenants.id] }),
  customer: one(customers, { fields: [orders.customerId], references: [customers.id] }),
  items: many(orderItems),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, { fields: [orderItems.orderId], references: [orders.id] }),
  product: one(products, { fields: [orderItems.productId], references: [products.id] }),
}));

/* ------------------------------------------------------------------ */
/* Tipos inferidos                                                     */
/* ------------------------------------------------------------------ */

export type Tenant = typeof tenants.$inferSelect;
export type NewTenant = typeof tenants.$inferInsert;
export type AdminUser = typeof adminUsers.$inferSelect;
export type NewAdminUser = typeof adminUsers.$inferInsert;
export type Category = typeof categories.$inferSelect;
export type NewCategory = typeof categories.$inferInsert;
export type Product = typeof products.$inferSelect;
export type NewProduct = typeof products.$inferInsert;
export type AddonGroup = typeof addonGroups.$inferSelect;
export type NewAddonGroup = typeof addonGroups.$inferInsert;
export type Addon = typeof addons.$inferSelect;
export type NewAddon = typeof addons.$inferInsert;
export type DeliveryZone = typeof deliveryZones.$inferSelect;
export type NewDeliveryZone = typeof deliveryZones.$inferInsert;
export type Customer = typeof customers.$inferSelect;
export type NewCustomer = typeof customers.$inferInsert;
export type CustomerAddress = typeof customerAddresses.$inferSelect;
export type NewCustomerAddress = typeof customerAddresses.$inferInsert;
/* ------------------------------------------------------------------ */
/* coupons (cupons promocionais)                                       */
/* ------------------------------------------------------------------ */

export const couponTypeEnum = pgEnum("coupon_type", ["PERCENT", "FIXED"]);

export const coupons = pgTable(
  "coupons",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    type: couponTypeEnum("type").notNull(),
    /** PERCENT: 1–100. FIXED: centavos. */
    value: integer("value").notNull(),
    minOrderCents: integer("min_order_cents").notNull().default(0),
    /** null = ilimitado. */
    maxUses: integer("max_uses"),
    usedCount: integer("used_count").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    /** null = sem validade. */
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    /** Cupom pessoal (campanhas): só este cliente pode usar. null = qualquer cliente. */
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "cascade" }),
    /** Teto do desconto em % do valor dos itens (cupons de cashback de milhas). null = sem teto. */
    maxDiscountPercent: integer("max_discount_percent"),
    /** Cupom de item grátis (milhas): desconta 1 unidade deste produto, que precisa estar no pedido. */
    freeProductId: uuid("free_product_id").references(() => products.id, { onDelete: "set null" }),
    /** Cupom de frete grátis (benefício de nível): zera a taxa de entrega. */
    freeShipping: boolean("free_shipping").notNull().default(false),
    /** Só vale no primeiro pedido do cliente nesta loja. */
    firstOrderOnly: boolean("first_order_only").notNull().default(false),
    /** Quantas vezes um MESMO cliente pode usar (pedidos pagos). null = sem limite por cliente. */
    maxUsesPerCustomer: integer("max_uses_per_customer"),
    /** Dias da semana em que vale (0 = domingo … 6 = sábado). null = todos. */
    validWeekdays: integer("valid_weekdays").array(),
    /** Janela de horário (minutos desde 00:00, Brasília). Ambos nulos = o dia todo. */
    validFromMinute: integer("valid_from_minute"),
    validToMinute: integer("valid_to_minute"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("coupons_tenant_code_uq").on(t.tenantId, t.code)],
);

export type Coupon = typeof coupons.$inferSelect;

export type Order = typeof orders.$inferSelect;
export type NewOrder = typeof orders.$inferInsert;
export type OrderItem = typeof orderItems.$inferSelect;
export type NewOrderItem = typeof orderItems.$inferInsert;

export type OrderStatus = (typeof orderStatusEnum.enumValues)[number];
export type DeliveryType = (typeof deliveryTypeEnum.enumValues)[number];
export type PaymentMethod = (typeof paymentMethodEnum.enumValues)[number];
export type AdminRole = (typeof adminRoleEnum.enumValues)[number];

/* ------------------------------------------------------------------ */
/* payments (cobranças no Asaas; trilha de auditoria)                  */
/* Nunca armazenar PAN, CVV ou validade do cartão: só ids/tokens do    */
/* gateway (PCI-DSS / LGPD).                                           */
/* ------------------------------------------------------------------ */

export type PaymentProvider = "asaas";
export type OnlinePaymentMethod = "PIX" | "CREDIT_CARD";
export type PaymentStatus =
  | "PENDING"
  /** Cartão aguardando análise de risco do Asaas. */
  | "RISK_ANALYSIS"
  | "CONFIRMED"
  | "RECEIVED"
  | "OVERDUE"
  | "REFUNDED"
  | "CHARGEBACK"
  | "FAILED"
  /** Cobrança removida no Asaas (troca de método, nova tentativa ou pedido expirado). */
  | "CANCELLED";

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    provider: text("provider").$type<PaymentProvider>().notNull().default("asaas"),
    /** Id da cobrança no gateway (pay_xxx). */
    providerPaymentId: text("provider_payment_id").notNull(),
    /** Id do cliente no gateway (cus_xxx). */
    providerCustomerId: text("provider_customer_id").notNull(),
    method: text("method").$type<OnlinePaymentMethod>().notNull(),
    amountCents: integer("amount_cents").notNull(),
    /** Taxa real cobrada pelo gateway (value − netValue do webhook). Nulo = ainda não informada (vale a estimativa). */
    providerFeeCents: integer("provider_fee_cents"),
    status: text("status").$type<PaymentStatus>().notNull().default("PENDING"),
    pixPayload: text("pix_payload"),
    pixQrCodeBase64: text("pix_qr_code_base64"),
    pixExpirationDate: timestamp("pix_expiration_date", { withTimezone: true }),
    invoiceUrl: text("invoice_url"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("payments_provider_payment_uq").on(t.providerPaymentId),
    index("payments_order_idx").on(t.orderId),
  ],
);

export type Payment = typeof payments.$inferSelect;
export type NewPayment = typeof payments.$inferInsert;

/* ------------------------------------------------------------------ */
/* order_timeline_events (histórico cronológico do pedido)             */
/* ------------------------------------------------------------------ */

export type OrderTimelineEventType =
  | "ORDER_CREATED"
  | "ORDER_CANCELED"
  | "PAYMENT_CONFIRMED"
  | "SENT_TO_SAIPOS"
  | "PAYMENT_REFUNDED"
  | "PAYMENT_CHARGEBACK"
  | "SAIPOS_CANCEL_ATTEMPT"
  | "SAIPOS_RECONCILED";

export const orderTimelineEvents = pgTable(
  "order_timeline_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    type: text("type").$type<OrderTimelineEventType>().notNull(),
    title: text("title").notNull(),
    description: text("description"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    /** Chave de idempotência (ex.: `<eventId>:refund`): retentativas do webhook não duplicam o registro. */
    dedupeKey: text("dedupe_key"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("order_timeline_order_idx").on(t.orderId, t.createdAt),
    uniqueIndex("order_timeline_dedupe_uq").on(t.dedupeKey),
  ],
);

export type OrderTimelineEvent = typeof orderTimelineEvents.$inferSelect;

/* ------------------------------------------------------------------ */
/* payment_events (idempotência de webhooks de pagamento)              */
/* ------------------------------------------------------------------ */

export const paymentEvents = pgTable(
  "payment_events",
  {
    /** ID único do evento enviado pelo gateway (evt_xxx no Asaas). */
    eventId: text("event_id").primaryKey(),
    eventType: text("event_type").notNull().default("UNKNOWN"),
    providerPaymentId: text("provider_payment_id"),
    orderId: uuid("order_id").references(() => orders.id, { onDelete: "cascade" }),
    /** Legado (webhook PIX genérico). */
    amountCents: integer("amount_cents"),
    /** Coluna física `received_at` mantida por compatibilidade com o webhook PIX genérico. */
    processedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("payment_events_order_idx").on(t.orderId),
    index("payment_events_provider_payment_idx").on(t.providerPaymentId),
  ],
);

/* ------------------------------------------------------------------ */
/* operador da plataforma                                              */
/* ------------------------------------------------------------------ */

/** O que o operador fez. Sem chave estrangeira: o registro sobrevive à exclusão da loja. */
export const operatorAuditLog = pgTable(
  "operator_audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    operatorEmail: text("operator_email").notNull(),
    action: text("action").notNull(),
    tenantRef: uuid("tenant_ref"),
    tenantSlug: text("tenant_slug"),
    details: jsonb("details").$type<Record<string, string | number | boolean>>().notNull().default({}),
    ip: text("ip"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("operator_audit_log_created_idx").on(t.createdAt)],
);

/** Cada mensagem automática aceita pela Meta e o que aconteceu com ela depois (confirmada pelo webhook). */
export const whatsappDeliveries = pgTable(
  "whatsapp_deliveries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    wamid: text("wamid").notNull(),
    kind: text("kind").notNull(),
    phone: text("phone").notNull(),
    /** Nome do modelo; nulo = texto livre (dentro das 24 h). */
    template: text("template"),
    /** Registro de origem (envio da campanha ou item da fila). */
    sourceId: uuid("source_id"),
    status: text("status").notNull().default("SENT"),
    /** Última confirmação recebida da Meta (nulo = nenhuma). */
    statusAt: timestamp("status_at", { withTimezone: true }),
    errorCode: integer("error_code"),
    errorText: text("error_text"),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    readAt: timestamp("read_at", { withTimezone: true }),
    failedAt: timestamp("failed_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("whatsapp_deliveries_wamid_uq").on(t.tenantId, t.wamid),
    index("whatsapp_deliveries_sent_idx").on(t.tenantId, t.sentAt),
  ],
);

/** Última passagem da campanha automática por loja e o motivo de ter (ou não) enviado. */
export const marketingRunStatus = pgTable("marketing_run_status", {
  tenantId: uuid("tenant_id")
    .primaryKey()
    .references(() => tenants.id, { onDelete: "cascade" }),
  ranAt: timestamp("ran_at", { withTimezone: true }).notNull(),
  reason: text("reason"),
  candidates: integer("candidates").notNull().default(0),
  sent: integer("sent").notNull().default(0),
  skipped: integer("skipped").notNull().default(0),
  failed: integer("failed").notNull().default(0),
  lastSentAt: timestamp("last_sent_at", { withTimezone: true }),
});

/** Um registro por problema aberto na plataforma (ver `infra/super-admin/alerts.ts`). */
export const operatorAlerts = pgTable("operator_alerts", {
  key: text("key").primaryKey(),
  kind: text("kind").notNull(),
  tenantRef: uuid("tenant_ref"),
  tenantSlug: text("tenant_slug"),
  message: text("message").notNull(),
  firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  notifiedAt: timestamp("notified_at", { withTimezone: true }),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
});

/** Última execução de cada agendamento e desde quando roda sem falhas. */
export const operatorHeartbeats = pgTable("operator_heartbeats", {
  job: text("job").primaryKey(),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }).notNull(),
  streakStartedAt: timestamp("streak_started_at", { withTimezone: true }).notNull(),
});

/** Consumo mensal das APIs externas (plataforma inteira; ver `core/super-admin/usage.ts`). Mês em UTC. */
export const apiUsageMonthly = pgTable(
  "api_usage_monthly",
  {
    month: text("month").notNull(),
    provider: text("provider").notNull(),
    quantity: bigint("quantity", { mode: "number" }).notNull().default(0),
    inputTokens: bigint("input_tokens", { mode: "number" }).notNull().default(0),
    outputTokens: bigint("output_tokens", { mode: "number" }).notNull().default(0),
    costMicroUsd: bigint("cost_micro_usd", { mode: "number" }).notNull().default(0),
    paidCostMicroUsd: bigint("paid_cost_micro_usd", { mode: "number" }).notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ name: "api_usage_monthly_pk", columns: [t.month, t.provider] })],
);

export const superAdminTotp = pgTable("super_admin_totp", {
  email: text("email").primaryKey(),
  secretEncrypted: text("secret_encrypted").notNull(),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  lastUsedStep: integer("last_used_step"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/* ------------------------------------------------------------------ */
/* integrações por loja                                                */
/* ------------------------------------------------------------------ */

/** Contas externas DE CADA loja (ver `core/integrations/config.ts`). Segredos cifrados; sem linha = nada conectado. */
export const tenantIntegrations = pgTable(
  "tenant_integrations",
  {
    tenantId: uuid("tenant_id")
      .primaryKey()
      .references(() => tenants.id, { onDelete: "cascade" }),
    saiposPartnerId: text("saipos_partner_id"),
    saiposSecretEncrypted: text("saipos_secret_encrypted"),
    saiposStoreId: text("saipos_store_id"),
    saiposWebhookKey: text("saipos_webhook_key"),
    saiposWebhookSecretHash: text("saipos_webhook_secret_hash"),
    metaPixelId: text("meta_pixel_id"),
    metaCapiTokenEncrypted: text("meta_capi_token_encrypted"),
    gaMeasurementId: text("ga_measurement_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("tenant_integrations_saipos_webhook_key_uq").on(t.saiposWebhookKey)],
);

/* ------------------------------------------------------------------ */
/* WhatsApp Bot (Meta Cloud API)                                       */
/* ------------------------------------------------------------------ */

export type WhatsAppSessionState =
  | "IDLE"
  | "GREETING"
  | "BROWSING"
  | "CONFIRMING_ORDER"
  | "AWAITING_PAYMENT"
  | "COMPLETED";

export type WhatsAppDraftCartItem = {
  productId: string;
  quantity: number;
  notes?: string | null;
  addons?: { addonId: string; quantity: number }[];
};

export type WhatsAppMessageRole = "user" | "assistant" | "system";
export type WhatsAppMediaType = "text" | "audio" | "image" | "sticker" | "interactive";

/** Sessão da conversa. PK = loja + telefone E.164 só com dígitos (ex.: 5543999999999). */
export const whatsappSessions = pgTable(
  "whatsapp_sessions",
  {
    /** Loja dona da conversa: TODA consulta filtra por ela (ver `infra/whatsapp/tenant-data.ts`). */
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    phone: text("phone").notNull(),
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
    state: text("state").$type<WhatsAppSessionState>().notNull().default("GREETING"),
    draftCart: jsonb("draft_cart").$type<WhatsAppDraftCartItem[]>(),
    deliveryAddress: jsonb("delivery_address").$type<AddressSnapshot>(),
    /** Transbordo humano: enquanto > now(), a IA não responde. */
    botPausedUntil: timestamp("bot_paused_until", { withTimezone: true }),
    /** Lock atômico do turno: enquanto > now(), outro processo já está respondendo este telefone. */
    processingLockUntil: timestamp("processing_lock_until", { withTimezone: true }),
    /** O cliente já confirmou o endereço de entrega: não perguntar de novo. */
    addressConfirmed: boolean("address_confirmed").notNull().default(false),
    /** Forma de pagamento já escolhida neste pedido (null = ainda não escolheu). */
    paymentMethod: text("payment_method").$type<PaymentMethod>(),
    /** O cliente pediu para não receber mensagens de marketing/retorno (PARAR). */
    marketingOptOutAt: timestamp("marketing_opt_out_at", { withTimezone: true }),
    /** Anúncio "Clique para o WhatsApp" que originou a conversa (vale 7 dias). */
    adReferral: jsonb("ad_referral").$type<AdReferral>(),
    /** Início do pedido atual: o histórico enviado à IA só considera mensagens a partir daqui. */
    sessionStartedAt: timestamp("session_started_at", { withTimezone: true }).notNull().defaultNow(),
    lastInteractionAt: timestamp("last_interaction_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.phone] }), index("whatsapp_sessions_customer_idx").on(t.customerId)],
);

/** Histórico + deduplicação (wamid único da Meta). */
export const whatsappMessages = pgTable(
  "whatsapp_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Loja dona da conversa: TODA consulta filtra por ela (ver `infra/whatsapp/tenant-data.ts`). */
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    wamid: text("wamid").unique(),
    phone: text("phone").notNull(),
    role: text("role").$type<WhatsAppMessageRole>().notNull(),
    content: text("content").notNull(),
    mediaType: text("media_type").$type<WhatsAppMediaType>().notNull().default("text"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("whatsapp_messages_phone_idx").on(t.tenantId, t.phone, t.createdAt)],
);

/** Buffer de debounce: mensagens "picadas" são agrupadas antes de processar. */
export const whatsappInboxBuffer = pgTable(
  "whatsapp_inbox_buffer",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Loja dona da conversa: TODA consulta filtra por ela (ver `infra/whatsapp/tenant-data.ts`). */
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    phone: text("phone").notNull(),
    wamid: text("wamid").notNull().unique(),
    payload: jsonb("payload").notNull(),
    processed: boolean("processed").notNull().default(false),
    /** Quantas vezes um turno tentou processar este item (>= 3: desiste, para não entrar em loop). */
    attempts: integer("attempts").notNull().default(0),
    /** Reserva temporária enquanto um turno processa; expira sozinha se o processo morrer no meio. */
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("whatsapp_inbox_phone_idx").on(t.tenantId, t.phone, t.processed, t.receivedAt)],
);

/* ------------------------------------------------------------------ */
/* whatsapp_followups (retorno automático ao cliente)                  */
/* ------------------------------------------------------------------ */

export type WhatsAppFollowupKind = "REOPEN" | "ABANDONED_CHAT" | "ABANDONED_CART";
export type WhatsAppFollowupStatus = "PENDING" | "SENT" | "CANCELLED" | "SKIPPED";

/** Fila de mensagens ativas. Uma pendente por loja e telefone; o cron envia quando a loja abre. */
export const whatsappFollowups = pgTable(
  "whatsapp_followups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Loja dona da conversa: TODA consulta filtra por ela (ver `infra/whatsapp/tenant-data.ts`). */
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    phone: text("phone").notNull(),
    kind: text("kind").$type<WhatsAppFollowupKind>().notNull().default("REOPEN"),
    status: text("status").$type<WhatsAppFollowupStatus>().notNull().default("PENDING"),
    scheduledFor: timestamp("scheduled_for", { withTimezone: true }).notNull(),
    /** Última mensagem do cliente: a janela de 24 h do texto livre conta a partir dela. */
    lastCustomerMessageAt: timestamp("last_customer_message_at", { withTimezone: true }).notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    /** "template" ou "text" (como foi enviado) ou o motivo do cancelamento/descarte. */
    outcome: text("outcome"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("whatsapp_followups_due_idx").on(t.tenantId, t.status, t.scheduledFor),
    uniqueIndex("whatsapp_followups_pending_uq")
      .on(t.tenantId, t.phone)
      .where(sql`${t.status} = 'PENDING'`),
  ],
);

/* ------------------------------------------------------------------ */
/* marketing (campanhas de remarketing)                                */
/* ------------------------------------------------------------------ */

/** Configuração das campanhas (uma linha por loja). Sem linha = padrões e campanhas desligadas. */
export const marketingSettings = pgTable("marketing_settings", {
  tenantId: uuid("tenant_id")
    .primaryKey()
    .references(() => tenants.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull().default(false),
  discountMinPercent: integer("discount_min_percent").notNull().default(5),
  discountMaxPercent: integer("discount_max_percent").notNull().default(15),
  /** Bônus (em pontos percentuais) somado ao sorteio para clientes fãs, limitado ao máximo. */
  fanBonusPercent: integer("fan_bonus_percent").notNull().default(5),
  couponValidHours: integer("coupon_valid_hours").notNull().default(48),
  couponMinOrderCents: integer("coupon_min_order_cents").notNull().default(0),
  /** Intervalo mínimo entre duas mensagens de marketing para o mesmo cliente. */
  minDaysBetween: integer("min_days_between").notNull().default(7),
  sendFromHour: integer("send_from_hour").notNull().default(10),
  sendUntilHour: integer("send_until_hour").notNull().default(21),
  targetAtRisk: boolean("target_at_risk").notNull().default(true),
  targetLost: boolean("target_lost").notNull().default(true),
  targetNew: boolean("target_new").notNull().default(true),
  targetFrequent: boolean("target_frequent").notNull().default(false),
  /** Limite diário de mensagens da régua (0 = sem limite). */
  maxPerDay: integer("max_per_day").notNull().default(30),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type FunnelEventType = "VISIT" | "VIEW_PRODUCT" | "ADD_TO_CART" | "CHECKOUT";

/** Funil do cardápio (visitas anônimas, sem dados pessoais): o visitante é um id aleatório do navegador. */
export const funnelEvents = pgTable(
  "funnel_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    visitorId: text("visitor_id").notNull(),
    event: text("event").$type<FunnelEventType>().notNull(),
    productId: uuid("product_id"),
    source: text("source"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("funnel_events_tenant_idx").on(t.tenantId, t.createdAt)],
);

export type MarketingSendStatus = "SENT" | "SKIPPED" | "FAILED";

/** Registro de cada tentativa de campanha: limite por cliente, auditoria e atribuição (cupom -> pedido). */
export const marketingSends = pgTable(
  "marketing_sends",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    phone: text("phone").notNull(),
    segment: text("segment").notNull(),
    isFan: boolean("is_fan").notNull().default(false),
    status: text("status").$type<MarketingSendStatus>().notNull(),
    /** "text" | "template" quando enviado; motivo quando não (ex.: WAITING_TEMPLATE, SEND_FAILED). */
    outcome: text("outcome"),
    couponId: uuid("coupon_id").references(() => coupons.id, { onDelete: "set null" }),
    discountPercent: integer("discount_percent"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    /** Dia (Brasília) da reserva: um disparo por cliente e dia, mesmo com duas execuções juntas. */
    sendDay: text("send_day"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("marketing_sends_customer_idx").on(t.customerId, t.createdAt),
    uniqueIndex("marketing_sends_customer_day_uq")
      .on(t.tenantId, t.customerId, t.sendDay)
      .where(sql`${t.sendDay} IS NOT NULL`),
  ],
);

/* ------------------------------------------------------------------ */
/* milhas (programa de fidelidade)                                     */
/* ------------------------------------------------------------------ */

/** Configuração do programa (uma linha por loja). Sem linha = padrões, programa DESLIGADO. */
export const milesSettings = pgTable("miles_settings", {
  tenantId: uuid("tenant_id")
    .primaryKey()
    .references(() => tenants.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull().default(false),
  /** Milhas ganhas por R$ 1,00 em itens (já com desconto de cupom, sem a taxa de entrega). */
  milesPerReal: integer("miles_per_real").notNull().default(10),
  /** Validade das milhas ganhas, em meses (0 = não expiram). */
  validityMonths: integer("validity_months").notNull().default(12),
  /** Validade renovável: dias após o último pedido pago (0 = desligado). */
  rollingValidityDays: integer("rolling_validity_days").notNull().default(45),
  tierWindowDays: integer("tier_window_days").notNull().default(90),
  executiveMinOrders: integer("executive_min_orders").notNull().default(4),
  executiveMultiplierPct: integer("executive_multiplier_pct").notNull().default(120),
  firstClassMinOrders: integer("first_class_min_orders").notNull().default(10),
  firstClassMultiplierPct: integer("first_class_multiplier_pct").notNull().default(150),
  /** Benefício mensal da Executiva e Primeira Classe: desconto (centavos) em pedidos acima do mínimo. 0 = desligado. */
  tierBenefitCents: integer("tier_benefit_cents").notNull().default(400),
  tierBenefitMinOrderCents: integer("tier_benefit_min_order_cents").notNull().default(5000),
  /** Benefício mensal da Primeira Classe: cupom de frete grátis. */
  firstClassFreeShipping: boolean("first_class_free_shipping").notNull().default(true),
  /** Validade do cupom gerado no resgate, em dias. */
  rewardCouponValidDays: integer("reward_coupon_valid_days").notNull().default(15),
  /** Milhas de boas-vindas, pagas uma vez por cliente no primeiro pedido pago (0 = sem bônus). */
  welcomeBonusMiles: integer("welcome_bonus_miles").notNull().default(150),
  /** Cashback livre: quantas milhas valem R$ 1,00 de desconto. */
  cashbackMilesPerReal: integer("cashback_miles_per_real").notNull().default(200),
  /** Cashback livre: mínimo de milhas por resgate. */
  cashbackMinMiles: integer("cashback_min_miles").notNull().default(500),
  /** Teto do desconto de cashback, em % do valor dos itens do pedido (0 = sem teto). */
  cashbackCapPercent: integer("cashback_cap_percent").notNull().default(30),
  /** Pedido mínimo (itens) para usar qualquer cupom gerado por milhas. */
  redeemMinOrderCents: integer("redeem_min_order_cents").notNull().default(3500),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Recompensas da "loja de milhas": X milhas viram um cupom de desconto pessoal. */
export const milesRewards = pgTable(
  "miles_rewards",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    milesCost: integer("miles_cost").notNull(),
    /** Desconto em centavos, só sobre os itens. */
    discountCents: integer("discount_cents").notNull(),
    minOrderCents: integer("min_order_cents").notNull().default(0),
    /** Item grátis: se preenchido, a recompensa é 1 unidade deste produto (o desconto em R$ vira o preço dele). */
    freeProductId: uuid("free_product_id").references(() => products.id, { onDelete: "set null" }),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("miles_rewards_tenant_idx").on(t.tenantId)],
);

export type MilesEntryType = "EARN" | "REDEEM" | "REVERSAL" | "BONUS" | "ADJUST";

/** Extrato: todo crédito/débito de milhas. O saldo é calculado a partir daqui (nunca guardado). */
export const milesLedger = pgTable(
  "miles_ledger",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    type: text("type").$type<MilesEntryType>().notNull(),
    /** Positivo = crédito, negativo = débito. */
    miles: integer("miles").notNull(),
    orderId: uuid("order_id").references(() => orders.id, { onDelete: "set null" }),
    rewardId: uuid("reward_id").references(() => milesRewards.id, { onDelete: "set null" }),
    couponId: uuid("coupon_id").references(() => coupons.id, { onDelete: "set null" }),
    description: text("description").notNull(),
    /** Só nos créditos: depois desta data as milhas não valem mais. */
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("miles_ledger_customer_idx").on(t.customerId, t.createdAt),
    uniqueIndex("miles_ledger_order_type_uq")
      .on(t.orderId, t.type)
      .where(sql`${t.orderId} IS NOT NULL AND ${t.type} IN ('EARN','REVERSAL')`),
    uniqueIndex("miles_ledger_welcome_uq")
      .on(t.customerId)
      .where(sql`${t.type} = 'BONUS' AND ${t.description} = 'Bônus de boas-vindas'`),
  ],
);

/** Missões ("Peça 3x no mês +300 milhas"): o progresso sai dos pedidos; o bônus cai uma vez por período. */
export const milesMissions = pgTable(
  "miles_missions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** "WEEK" (segunda a domingo) ou "MONTH" (mês civil), no horário de Brasília. */
    period: text("period").$type<"WEEK" | "MONTH">().notNull(),
    targetOrders: integer("target_orders").notNull(),
    /** Só contam pedidos com itens (já com desconto) a partir deste valor. */
    minOrderCents: integer("min_order_cents").notNull().default(0),
    bonusMiles: integer("bonus_miles").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("miles_missions_tenant_idx").on(t.tenantId)],
);

/** Bônus já pago: a chave única (missão, cliente, período) impede pagar duas vezes. */
export const milesMissionAwards = pgTable(
  "miles_mission_awards",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    missionId: uuid("mission_id")
      .notNull()
      .references(() => milesMissions.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    periodKey: text("period_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("miles_mission_awards_uq").on(t.missionId, t.customerId, t.periodKey)],
);

/* ------------------------------------------------------------------ */
/* entregadores próprios (app do entregador)                            */
/* ------------------------------------------------------------------ */

/** Entregador próprio: conta separada do painel (entra só no app /entregador; nunca vê cardápio, finanças ou config). */
export const couriers = pgTable(
  "couriers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** Celular (DDD + número, só dígitos): é o usuário do login. */
    phone: text("phone").notNull(),
    passwordHash: text("password_hash").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    /** Sobe a cada logout/troca de senha: derruba as sessões antigas. */
    tokenVersion: integer("token_version").notNull().default(0),
    /** Turno: true só enquanto ele está disponível para receber entregas. */
    isOnline: boolean("is_online").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("couriers_tenant_phone_uq").on(t.tenantId, t.phone)],
);

/* ------------------------------------------------------------------ */
/* salão: garçons, mesas e contas (sessões de mesa)                     */
/* ------------------------------------------------------------------ */

/** Como o pedido de salão entrou: QR da mesa, lançado por garçom ou pelo painel (balcão/caixa). */
export type OrderOrigin = "QR" | "WAITER" | "COUNTER";

/** Garçom: conta SEPARADA do painel e do entregador (login por celular + senha; app em /garcom na fase 2). */
export const waiters = pgTable(
  "waiters",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** Celular (DDD + número, só dígitos): é o usuário do login. */
    phone: text("phone").notNull(),
    passwordHash: text("password_hash").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    /** Sobe a cada logout/troca de senha: derruba as sessões antigas. */
    tokenVersion: integer("token_version").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("waiters_tenant_phone_uq").on(t.tenantId, t.phone)],
);

/** Mesa física. O estado (livre/ocupada/limpar) é derivado: ver `core/tables/table-status.ts`. */
export const diningTables = pgTable(
  "dining_tables",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    /** Nome exibido ("1", "12", "Varanda 3"). Único por loja. */
    label: text("label").notNull(),
    seats: integer("seats").notNull().default(4),
    /** Ambiente ("Salão", "Varanda"): só agrupa na grade. */
    area: text("area"),
    /** Token aleatório e estável que vai no QR impresso (`/mesa/<token>`). */
    qrToken: text("qr_token").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    /** Conta fechada e a mesa ainda não foi liberada (limpeza pendente). */
    needsCleaning: boolean("needs_cleaning").notNull().default(false),
    /** Cliente tocou em "Chamar garçom" / "Pedir a conta" no QR; a equipe zera ao atender. */
    callWaiterAt: timestamp("call_waiter_at", { withTimezone: true }),
    billRequestedAt: timestamp("bill_requested_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("dining_tables_tenant_label_uq").on(t.tenantId, t.label),
    uniqueIndex("dining_tables_qr_token_uq").on(t.qrToken),
  ],
);

export type TableSessionStatus = "OPEN" | "CLOSED";

/** Pagamento lançado no fechamento da conta (uma conta pode ter vários: divisão entre formas). */
export type TableSessionPayment = {
  method: "CASH" | "CARD_ON_DELIVERY" | "PIX" | "CREDIT_CARD";
  amountCents: number;
};

/** Conta (comanda) de uma mesa: do "abrir mesa" ao "fechar conta". No máximo UMA aberta por mesa. */
export const tableSessions = pgTable(
  "table_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    tableId: uuid("table_id")
      .notNull()
      .references(() => diningTables.id, { onDelete: "cascade" }),
    /** Garçom responsável (nulo = aberta pelo cliente no QR ou pelo painel). */
    waiterId: uuid("waiter_id").references(() => waiters.id, { onDelete: "set null" }),
    status: text("status").$type<TableSessionStatus>().notNull().default("OPEN"),
    guests: integer("guests").notNull().default(1),
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    /** Taxa de serviço (%) vigente ao abrir, e se foi cobrada no fechamento. */
    serviceFeePct: integer("service_fee_pct").notNull().default(0),
    serviceFeeApplied: boolean("service_fee_applied").notNull().default(true),
    /** Totais gravados no fechamento (centavos), para o relatório não depender de recalcular. */
    subtotalCents: integer("subtotal_cents"),
    serviceFeeCents: integer("service_fee_cents"),
    totalCents: integer("total_cents"),
    payments: jsonb("payments").$type<TableSessionPayment[]>(),
    /** Quem fechou (nome do operador ou do garçom). */
    closedBy: text("closed_by"),
    /** Quem abriu: "CLIENT" (QR), "WAITER" ou "PANEL". */
    openedBy: text("opened_by").notNull().default("PANEL"),
    /** Quando a taxa de serviço desta conta foi repassada/acertada com o garçom. */
    waiterFeeSettledAt: timestamp("waiter_fee_settled_at", { withTimezone: true }),
  },
  (t) => [
    index("table_sessions_tenant_status_idx").on(t.tenantId, t.status),
    index("table_sessions_tenant_closed_idx").on(t.tenantId, t.closedAt),
    uniqueIndex("table_sessions_one_open_uq").on(t.tableId).where(sql`${t.status} = 'OPEN'`),
  ],
);

/* ------------------------------------------------------------------ */
/* impressão: agente instalado na loja + fila de comandas               */
/* ------------------------------------------------------------------ */

export type PrintJobStatus = "PENDING" | "PRINTING" | "DONE" | "FAILED";

/** Agente de impressão da loja (programa instalado no computador da impressora). Só o hash da chave fica guardado. */
export const printAgents = pgTable(
  "print_agents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("print_agents_tenant_uq").on(t.tenantId), uniqueIndex("print_agents_token_uq").on(t.tokenHash)],
);

/** Comanda na fila de impressão: `payload` são os bytes ESC/POS (base64) já prontos para a impressora. */
export const printJobs = pgTable(
  "print_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    orderId: uuid("order_id").references(() => orders.id, { onDelete: "set null" }),
    /** ORDER (pedido real) ou TEST (página de teste da Config). */
    kind: text("kind").notNull().default("ORDER"),
    /** Por que imprimiu (ALL, SAIPOS_FAILED, SAIPOS_OFF, SAIPOS_SLOW). */
    reason: text("reason"),
    payload: text("payload").notNull(),
    status: text("status").$type<PrintJobStatus>().notNull().default("PENDING"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    printedAt: timestamp("printed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("print_jobs_tenant_status_idx").on(t.tenantId, t.status, t.createdAt)],
);

/* ------------------------------------------------------------------ */
/* carrinho salvo (resgate de carrinho abandonado)                      */
/* ------------------------------------------------------------------ */

/** Item do carrinho como o cliente deixou. Preço e disponibilidade NUNCA são guardados: voltam do catálogo atual. */
export type SavedCartItem = {
  productId: string;
  /** Nome na hora em que o carrinho foi salvo (só para avisar o que saiu do cardápio). */
  name: string;
  quantity: number;
  addons: { addonId: string; quantity: number }[];
  note?: string | null;
};

/**
 * Último carrinho do checkout de um cliente identificado (WhatsApp validado). Um por cliente; apagado quando ele pede.
 * O `token` é o sufixo do botão do template de resgate (/carrinho/{token}).
 */
export const abandonedCarts = pgTable(
  "abandoned_carts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    token: text("token").notNull(),
    items: jsonb("items").$type<SavedCartItem[]>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("abandoned_carts_customer_uq").on(t.customerId),
    uniqueIndex("abandoned_carts_token_uq").on(t.token),
  ],
);

/** Aparelho do entregador inscrito em notificações push (um entregador pode ter vários). */
export const courierPushSubscriptions = pgTable(
  "courier_push_subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    courierId: uuid("courier_id")
      .notNull()
      .references(() => couriers.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("courier_push_endpoint_uq").on(t.endpoint), index("courier_push_courier_idx").on(t.courierId)],
);

/** Consumo mensal estimado de tiles do mapa de satélite (informado pelos navegadores): base do orçamento que aciona o fallback. */
export const mapUsage = pgTable(
  "map_usage",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    /** Mês de cobrança em UTC, ex.: "2026-11". */
    month: text("month").notNull(),
    tiles: integer("tiles").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("map_usage_tenant_month_uq").on(t.tenantId, t.month)],
);

/* ------------------------------------------------------------------ */
/* financeiro: plano de contas, razão, inventário, caixa e config       */
/* ------------------------------------------------------------------ */

/** Plano de contas gerencial por tenant. Contas `isSystem` não podem ser excluídas (a automação depende delas). */
export const chartOfAccounts = pgTable(
  "chart_of_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    dreGroup: text("dre_group").$type<DreGroup>().notNull(),
    nature: text("nature").$type<AccountNature>().notNull(),
    isSystem: boolean("is_system").notNull().default(false),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("chart_of_accounts_tenant_code_uq").on(t.tenantId, t.code)],
);

/** Razão financeiro único. Valor sempre positivo; o efeito vem da natureza da conta. */
export const financialEntries = pgTable(
  "financial_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => chartOfAccounts.id, { onDelete: "restrict" }),
    description: text("description").notNull(),
    amountCents: integer("amount_cents").notNull(),
    /** Fato gerador, `YYYY-MM-DD` (Brasília). */
    competenceDate: text("competence_date").notNull(),
    /** Data efetiva no caixa/banco, `YYYY-MM-DD`; nulo = ainda não liquidado. */
    settlementDate: text("settlement_date"),
    status: text("status").$type<EntryStatus>().notNull().default("PENDING"),
    paymentMethod: text("payment_method").$type<FinancePaymentMethod>(),
    sourceType: text("source_type").$type<EntrySourceType>().notNull(),
    /** Chave de idempotência junto com tenant e tipo: o mesmo fato nunca gera dois lançamentos. */
    sourceId: text("source_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("financial_entries_source_uq").on(t.tenantId, t.sourceType, t.sourceId),
    index("financial_entries_competence_idx").on(t.tenantId, t.competenceDate),
    index("financial_entries_settlement_idx").on(t.tenantId, t.settlementDate),
  ],
);

/** Inventário periódico (valor do estoque no fechamento do mês) para o CMV = inicial + compras - final. */
export const monthlyInventorySnapshots = pgTable(
  "monthly_inventory_snapshots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    /** `YYYY-MM`. */
    referenceMonth: text("reference_month").notNull(),
    closingStockValueCents: integer("closing_stock_value_cents").notNull(),
    notes: text("notes"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [uniqueIndex("monthly_inventory_tenant_month_uq").on(t.tenantId, t.referenceMonth)],
);

/** Turno de caixa (gaveta): abertura e conferência final; as sangrias são lançamentos `CASH_DRAWER`. */
export const cashDrawerShifts = pgTable(
  "cash_drawer_shifts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    /** Dia do turno, `YYYY-MM-DD`. Um por dia. */
    shiftDate: text("shift_date").notNull(),
    openingCents: integer("opening_cents").notNull(),
    countedCents: integer("counted_cents"),
    notes: text("notes"),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** Quem abriu/fechou o turno (nome gravado na hora; `db:migrate-cash-register`). */
    openedByName: text("opened_by_name"),
    closedByName: text("closed_by_name"),
  },
  (t) => [uniqueIndex("cash_drawer_tenant_date_uq").on(t.tenantId, t.shiftDate)],
);

/** Suprimentos (entradas manuais de dinheiro) de um turno de caixa. A sangria é um lançamento `CASH_DRAWER` no razão. */
export const cashDrawerSupplies = pgTable(
  "cash_drawer_supplies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    shiftId: uuid("shift_id")
      .notNull()
      .references(() => cashDrawerShifts.id, { onDelete: "cascade" }),
    amountCents: integer("amount_cents").notNull(),
    reason: text("reason").notNull(),
    createdByName: text("created_by_name"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("cash_drawer_supplies_shift_idx").on(t.tenantId, t.shiftId)],
);

/** Parâmetros financeiros da loja (alíquota de imposto e taxas estimadas dos meios de pagamento). */
export const financeSettings = pgTable(
  "finance_settings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    settings: jsonb("settings").$type<Partial<FinanceSettings>>().notNull(),
    /** Último dia (`YYYY-MM-DD`) já fechado: nada manual com competência até aqui. Nulo = sem fechamento. */
    accountingClosedUntil: text("accounting_closed_until"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [uniqueIndex("finance_settings_tenant_uq").on(t.tenantId)],
);

/* ------------------------------------------------------------------ */
/* estoque permanente: insumos, fichas técnicas, kardex e NF-e          */
/* ------------------------------------------------------------------ */

/** Insumo/embalagem. Saldo e mínimo são inteiros na unidade base (G, ML, UN); custo em micro-centavos por unidade base. */
export const ingredients = pgTable(
  "ingredients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    sku: text("sku"),
    baseUnit: text("base_unit").$type<BaseUnit>().notNull(),
    currentStockBaseQty: integer("current_stock_base_qty").notNull().default(0),
    minStockBaseQty: integer("min_stock_base_qty").notNull().default(0),
    /** Custo médio ponderado: 1 centavo = 1.000.000. */
    averageCostMicro: bigint("average_cost_micro", { mode: "number" }).notNull().default(0),
    /** Conta do plano de contas (3.01 insumos ou 3.02 embalagens). */
    accountId: uuid("account_id")
      .notNull()
      .references(() => chartOfAccounts.id, { onDelete: "restrict" }),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ingredients_tenant_idx").on(t.tenantId), uniqueIndex("ingredients_tenant_name_uq").on(t.tenantId, t.name)],
);

/** Ficha técnica: um insumo numa receita de produto OU de adicional (exatamente um dos dois). */
export const productRecipes = pgTable(
  "product_recipes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    productId: uuid("product_id").references(() => products.id, { onDelete: "cascade" }),
    addonId: uuid("addon_id").references(() => addons.id, { onDelete: "cascade" }),
    /** Insumo da linha (ou, no lugar dele, `componentProductId`: exatamente um dos dois). */
    ingredientId: uuid("ingredient_id").references(() => ingredients.id, { onDelete: "restrict" }),
    /** Outro produto usado como componente (combo): vale a ficha dele, `netQtyBaseUnit` vezes. */
    componentProductId: uuid("component_product_id").references(() => products.id, { onDelete: "cascade" }),
    /** Quantidade líquida na unidade base do insumo; para componente, quantas unidades do produto. */
    netQtyBaseUnit: integer("net_qty_base_unit").notNull(),
    /** Fator de correção/cocção (1,25 = 20% de perda). */
    wasteFactor: numeric("waste_factor", { precision: 6, scale: 3 }).notNull().default("1.000"),
  },
  (t) => [
    index("product_recipes_tenant_idx").on(t.tenantId),
    index("product_recipes_product_idx").on(t.productId),
    index("product_recipes_addon_idx").on(t.addonId),
    index("product_recipes_component_idx").on(t.componentProductId),
    uniqueIndex("product_recipes_product_ing_uq").on(t.productId, t.ingredientId).where(sql`${t.productId} IS NOT NULL`),
    uniqueIndex("product_recipes_addon_ing_uq").on(t.addonId, t.ingredientId).where(sql`${t.addonId} IS NOT NULL`),
    uniqueIndex("product_recipes_product_comp_uq")
      .on(t.productId, t.componentProductId)
      .where(sql`${t.productId} IS NOT NULL AND ${t.componentProductId} IS NOT NULL`),
    uniqueIndex("product_recipes_addon_comp_uq")
      .on(t.addonId, t.componentProductId)
      .where(sql`${t.addonId} IS NOT NULL AND ${t.componentProductId} IS NOT NULL`),
  ],
);

export type StockMovementType = "PURCHASE_IN" | "ORDER_OUT" | "ORDER_CANCEL_IN" | "WASTE_LOSS" | "ADJUSTMENT";

/** Kardex. Quantidade com sinal (entrada positiva, saída negativa); única por (origem, insumo): impede baixa dupla. */
export const stockMovements = pgTable(
  "stock_movements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    ingredientId: uuid("ingredient_id")
      .notNull()
      .references(() => ingredients.id, { onDelete: "restrict" }),
    type: text("type").$type<StockMovementType>().notNull(),
    qtyBaseUnit: integer("qty_base_unit").notNull(),
    /** Custo unitário em micro-centavos (centavos teriam arredondamento demais para insumos por grama). */
    unitCostMicro: bigint("unit_cost_micro", { mode: "number" }).notNull().default(0),
    /** Valor da movimentação em centavos (sempre positivo; o sentido vem da quantidade). */
    totalCostCents: integer("total_cost_cents").notNull().default(0),
    /** ORDER, ORDER_CANCEL, NFE_XML ou MANUAL. */
    sourceType: text("source_type").notNull(),
    sourceId: text("source_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("stock_movements_source_uq").on(t.tenantId, t.sourceType, t.sourceId, t.ingredientId),
    index("stock_movements_tenant_created_idx").on(t.tenantId, t.createdAt),
    index("stock_movements_ingredient_idx").on(t.ingredientId, t.createdAt),
  ],
);

/** De-para do item do fornecedor (CNPJ + código) para o insumo, com o fator de embalagem da última importação. */
export const supplierItemMappings = pgTable(
  "supplier_item_mappings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    supplierCnpj: text("supplier_cnpj").notNull(),
    supplierItemCode: text("supplier_item_code").notNull(),
    supplierItemName: text("supplier_item_name").notNull(),
    ingredientId: uuid("ingredient_id")
      .notNull()
      .references(() => ingredients.id, { onDelete: "cascade" }),
    /** Unidades base por 1 unidade de compra (nulo = conversão automática). */
    factor: numeric("factor", { precision: 14, scale: 4 }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("supplier_item_mappings_uq").on(t.tenantId, t.supplierCnpj, t.supplierItemCode)],
);

/** NF-e já importada (chave de acesso única por tenant): barra a importação em duplicidade. */
export const nfeImports = pgTable(
  "nfe_imports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    accessKey: text("access_key").notNull(),
    number: text("number").notNull(),
    supplierCnpj: text("supplier_cnpj").notNull(),
    supplierName: text("supplier_name").notNull(),
    totalCents: integer("total_cents").notNull(),
    issuedOn: text("issued_on").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("nfe_imports_tenant_key_uq").on(t.tenantId, t.accessKey)],
);

/** Rascunho de compra lido de uma foto (WhatsApp ou upload). Só vira estoque e DRE quando o dono aprova. */
export const receiptDrafts = pgTable(
  "receipt_drafts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    source: text("source").$type<"WHATSAPP" | "UPLOAD">().notNull(),
    /** Idempotência: o mesmo webhook (wamid) nunca gera dois rascunhos. Nulo no upload. */
    whatsappMessageId: text("whatsapp_message_id"),
    extractionMethod: text("extraction_method").$type<"SEFAZ_QR" | "VISION_AI">().notNull(),
    merchantName: text("merchant_name").notNull().default(""),
    merchantCnpj: text("merchant_cnpj"),
    receiptDate: text("receipt_date"),
    totalCents: integer("total_cents").notNull().default(0),
    rawItemsJson: jsonb("raw_items_json").$type<ReceiptItem[]>().notNull(),
    status: text("status").$type<"PENDING_REVIEW" | "APPROVED" | "REJECTED">().notNull().default("PENDING_REVIEW"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("receipt_drafts_wamid_uq").on(t.tenantId, t.whatsappMessageId),
    index("receipt_drafts_tenant_status_idx").on(t.tenantId, t.status, t.createdAt),
  ],
);

/* ------------------------------------------------------------------ */
/* Conciliação bancária, tributação e documentos fiscais               */
/* ------------------------------------------------------------------ */

/** Transação do extrato OFX. `fitId` único por conta evita reimportar o mesmo extrato. */
export const bankTransactions = pgTable(
  "bank_transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    bankAccountLabel: text("bank_account_label").notNull(),
    fitId: text("fit_id").notNull(),
    postedDate: text("posted_date").notNull(),
    /** Com sinal: crédito positivo, débito negativo. */
    amountCents: integer("amount_cents").notNull(),
    memo: text("memo").notNull().default(""),
    reconciliationStatus: text("reconciliation_status").$type<ReconciliationStatus>().notNull().default("UNMATCHED"),
    matchedEntryId: uuid("matched_entry_id").references(() => financialEntries.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("bank_transactions_fit_uq").on(t.tenantId, t.bankAccountLabel, t.fitId),
    uniqueIndex("bank_transactions_entry_uq").on(t.matchedEntryId).where(sql`${t.matchedEntryId} is not null`),
    index("bank_transactions_status_idx").on(t.tenantId, t.reconciliationStatus, t.postedDate),
  ],
);

/** Configuração tributária e fiscal do tenant (uma linha por tenant). O token do emissor vai cifrado. */
export const tenantTaxSettings = pgTable("tenant_tax_settings", {
  tenantId: uuid("tenant_id")
    .primaryKey()
    .references(() => tenants.id, { onDelete: "cascade" }),
  taxRegime: text("tax_regime").notNull().default("SIMPLES_NACIONAL"),
  cnaePrincipal: text("cnae_principal").notNull().default(""),
  rbt12Cents: bigint("rbt12_cents", { mode: "number" }).notNull().default(0),
  effectiveDasRateBps: integer("effective_das_rate_bps").notNull().default(0),
  enableRtcTransition: boolean("enable_rtc_transition").notNull().default(false),
  csosnDefault: text("csosn_default").notNull().default("102"),
  ncmDefault: text("ncm_default").notNull().default(""),
  /** Produtos monofásicos / ST: saem da base do DAS. */
  monophasicProductIds: jsonb("monophasic_product_ids").$type<string[]>().notNull().default([]),
  fiscalProvider: text("fiscal_provider").notNull().default("NONE"),
  fiscalEnvironment: text("fiscal_environment").notNull().default("HOMOLOGACAO"),
  fiscalSeries: integer("fiscal_series").notNull().default(1),
  /** JSON `{ baseUrl, token }` cifrado com AES-GCM (`infra/security/secret-box.ts`). */
  fiscalConfigEncrypted: text("fiscal_config_encrypted"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

/**
 * Conta Asaas da própria loja (uma por tenant): o dinheiro do Pix/cartão cai direto na conta do lojista e nunca
 * passa pela do operador. A chave da API vai cifrada (AES-GCM); do token do webhook só o hash fica guardado.
 */
export const tenantPaymentCredentials = pgTable(
  "tenant_payment_credentials",
  {
    tenantId: uuid("tenant_id")
      .primaryKey()
      .references(() => tenants.id, { onDelete: "cascade" }),
    provider: text("provider").notNull().default("ASAAS"),
    /** SANDBOX (testes) ou PRODUCTION; define a URL da API (nunca vem digitada). */
    environment: text("environment").notNull().default("PRODUCTION"),
    apiKeyEncrypted: text("api_key_encrypted").notNull(),
    /** Últimos 4 caracteres da chave, só para o dono reconhecer qual chave está ligada. */
    apiKeyLast4: text("api_key_last4").notNull().default(""),
    /** Identificador aleatório na URL do webhook desta loja (/api/webhooks/asaas/<chave>). */
    webhookKey: text("webhook_key").notNull(),
    /** SHA-256 (hex) do token enviado ao Asaas no cabeçalho do webhook; o token em si não é guardado. */
    webhookTokenHash: text("webhook_token_hash").notNull(),
    /** PENDING = ainda não registrado; REGISTERED = registrado pela API; MANUAL = o dono cadastrou à mão; FAILED. */
    webhookStatus: text("webhook_status").notNull().default("PENDING"),
    webhookError: text("webhook_error"),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [uniqueIndex("tenant_payment_credentials_webhook_key_uq").on(t.webhookKey)],
);

/**
 * Número de WhatsApp da própria loja (Cloud API da Meta; um por tenant). O token do usuário do sistema vai cifrado
 * (AES-GCM) e nunca volta ao navegador. `phone_number_id` é único: o webhook descobre a loja por ele.
 */
export const tenantWhatsappChannels = pgTable(
  "tenant_whatsapp_channels",
  {
    tenantId: uuid("tenant_id")
      .primaryKey()
      .references(() => tenants.id, { onDelete: "cascade" }),
    phoneNumberId: text("phone_number_id").notNull(),
    /** Conta do WhatsApp Business (WABA) da loja: onde os modelos de mensagem são criados e aprovados. */
    wabaId: text("waba_id").notNull(),
    accessTokenEncrypted: text("access_token_encrypted").notNull(),
    accessTokenLast4: text("access_token_last4").notNull().default(""),
    /** Número como o cliente vê (só para o dono reconhecer). */
    displayPhone: text("display_phone"),
    /** ACTIVE envia e recebe; DISABLED desliga sem apagar. */
    status: text("status").notNull().default("ACTIVE"),
    /** Quando o app foi inscrito na conta (POST /{waba}/subscribed_apps); nulo = ainda não. */
    subscribedAt: timestamp("subscribed_at", { withTimezone: true }),
    subscribeError: text("subscribe_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [uniqueIndex("tenant_whatsapp_channels_phone_number_id_uq").on(t.phoneNumberId)],
);

/** NFC-e (modelo 65) de um pedido. Um documento por pedido: o `id` é a referência de idempotência no emissor. */
export const fiscalDocuments = pgTable(
  "fiscal_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    model: text("model").notNull().default("65"),
    number: integer("number"),
    series: integer("series"),
    accessKey: text("access_key"),
    status: text("status").$type<FiscalStatus>().notNull().default("PENDING"),
    xmlUrl: text("xml_url"),
    danfeUrl: text("danfe_url"),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("fiscal_documents_order_uq").on(t.tenantId, t.orderId, t.model),
    index("fiscal_documents_status_idx").on(t.tenantId, t.status),
  ],
);

/** Auditoria do fechamento mensal: quem fechou/reabriu, quando, de que estado para qual e por quê. */
export const accountingLockEvents = pgTable(
  "accounting_lock_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    action: text("action").$type<"CLOSE" | "REOPEN">().notNull(),
    month: text("month").notNull(),
    previousClosedUntil: text("previous_closed_until"),
    newClosedUntil: text("new_closed_until"),
    reason: text("reason"),
    userId: uuid("user_id"),
    userName: text("user_name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("accounting_lock_events_tenant_idx").on(t.tenantId, t.createdAt)],
);

/** Vínculo N-para-1: vários lançamentos conciliados com UMA transação do extrato (repasse agregado). */
export const bankTransactionEntries = pgTable(
  "bank_transaction_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    transactionId: uuid("transaction_id")
      .notNull()
      .references(() => bankTransactions.id, { onDelete: "cascade" }),
    entryId: uuid("entry_id")
      .notNull()
      .references(() => financialEntries.id, { onDelete: "cascade" }),
  },
  (t) => [
    uniqueIndex("bank_transaction_entries_entry_uq").on(t.entryId),
    index("bank_transaction_entries_tx_idx").on(t.transactionId),
  ],
);

export type ReservationStatus = "BOOKED" | "SEATED" | "CANCELED" | "NO_SHOW";

/** Reserva de mesa (Fase 3). Só "BOOKED" segura a mesa; ao sentar vira "SEATED" e aponta a conta aberta. */
export const tableReservations = pgTable(
  "table_reservations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    tableId: uuid("table_id")
      .notNull()
      .references(() => diningTables.id, { onDelete: "cascade" }),
    customerName: text("customer_name").notNull(),
    phone: text("phone"),
    guests: integer("guests").notNull().default(2),
    reservedFor: timestamp("reserved_for", { withTimezone: true }).notNull(),
    notes: text("notes"),
    status: text("status").$type<ReservationStatus>().notNull().default("BOOKED"),
    sessionId: uuid("session_id").references(() => tableSessions.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("table_reservations_tenant_time_idx").on(t.tenantId, t.reservedFor), index("table_reservations_table_idx").on(t.tableId, t.status)],
);

/**
 * Junção de mesas (festas, grupos grandes): as mesas ligadas a uma conta aberta. A mesa principal é a da própria conta
 * (`table_sessions.table_id`); estas são as extras. Uma mesa só pode estar ligada a UMA conta por vez; ao fechar a
 * conta os vínculos somem e todas as mesas ficam "a limpar".
 */
export const tableSessionLinks = pgTable(
  "table_session_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => tableSessions.id, { onDelete: "cascade" }),
    tableId: uuid("table_id")
      .notNull()
      .references(() => diningTables.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("table_session_links_table_uq").on(t.tableId), index("table_session_links_session_idx").on(t.sessionId)],
);

export type TableItemEventKind = "ITEM_CANCELED" | "ITEM_TRANSFERRED";

/**
 * Histórico de itens de uma conta de mesa: cancelamento (com motivo obrigatório) e transferência entre mesas. O item
 * cancelado sai do pedido (a cozinha, o razão e o estoque passam a enxergar só o que sobrou); aqui fica quem fez,
 * quando e por quê. Numa transferência, `session_id` é a conta de origem e `target_session_id` a de destino.
 */
export const tableItemEvents = pgTable(
  "table_item_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => tableSessions.id, { onDelete: "cascade" }),
    targetSessionId: uuid("target_session_id").references(() => tableSessions.id, { onDelete: "cascade" }),
    orderId: uuid("order_id").references(() => orders.id, { onDelete: "set null" }),
    kind: text("kind").$type<TableItemEventKind>().notNull(),
    itemName: text("item_name").notNull(),
    quantity: integer("quantity").notNull(),
    amountCents: integer("amount_cents").notNull(),
    reason: text("reason"),
    fromLabel: text("from_label"),
    toLabel: text("to_label"),
    actorName: text("actor_name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("table_item_events_session_idx").on(t.sessionId, t.createdAt), index("table_item_events_target_idx").on(t.targetSessionId)],
);
