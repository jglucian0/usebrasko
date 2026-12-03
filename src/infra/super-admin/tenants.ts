import bcrypt from "bcryptjs";
import { and, asc, desc, eq, sql } from "drizzle-orm";

import { checkTenantDeletion } from "@/core/super-admin/delete-plan";

import { resolveCustomerPortal, type CustomerPortalConfig } from "@/core/customer/portal";
import { resolveLoyalty, type LoyaltyProgram } from "@/core/loyalty/program";
import { resolveDineInSettings } from "@/core/store/dine-in-settings";
import { resolveNiche, type Niche } from "@/core/store/niche";
import { resolveTenantSeo, type TenantSeo } from "@/core/seo/tenant-seo";
import { resolveModules, type StoreModules } from "@/core/store/modules";
import { getStoreStatus } from "@/core/store/opening-hours";
import {
  buildTenantCreationPlan,
  customerPortalFromInput,
  seoFromInput,
  storedModulesFromInput,
  type CreateTenantInput,
  type UpdateTenantInput, themeWithBackground } from "@/core/super-admin/tenant-plan";
import { db } from "@/infra/db";
import { isUniqueViolation } from "@/infra/db/errors";
import { resolveBackgroundColor } from "@/lib/color-utils";
import { adminUsers, orders, storeSettings, tenantDomains, tenants } from "@/infra/db/schema";
import { defaultTenantSlug, isDefaultTenantSlug } from "@/core/tenant/default-tenant";

/** Gravação do operador: devolve a mensagem em português, sem lançar para erros previstos (duplicidade etc.). */
export type OperatorResult<T = null> = { ok: true; data: T } | { ok: false; error: string; field?: string };

export type TenantOverview = {
  id: string;
  name: string;
  slug: string;
  primaryColor: string;
  /** Cor de fundo da vitrine (vazio/nulo = desenho escuro). */
  backgroundColor: string | null;
  createdAt: Date;
  /** Endereço próprio cadastrado (domínio do cliente); nulo = só o endereço da plataforma. */
  host: string | null;
  isOpen: boolean;
  suspended: boolean;
  suspensionReason: string | null;
  modules: StoreModules;
  loyalty: LoyaltyProgram;
  customerPortal: CustomerPortalConfig;
  niche: Niche;
  seo: TenantSeo;
  ownerEmail: string | null;
  /** Pedidos da loja (a exclusão pede confirmação extra quando há). */
  orderCount: number;
  /** É a loja padrão da plataforma: não pode ser excluída. */
  isPlatformDefault: boolean;
};

/** Todas as lojas, da mais nova para a mais antiga, com o que o operador precisa ver numa olhada. */
export async function listTenantsOverview(now: Date = new Date()): Promise<TenantOverview[]> {
  const [rows, domains, owners, orderCounts] = await Promise.all([
    db
      .select({
        id: tenants.id,
        name: tenants.name,
        slug: tenants.slug,
        primaryColor: tenants.primaryColor,
        theme: tenants.theme,
        seo: tenants.seo,
        createdAt: tenants.createdAt,
        loyaltyProgramName: tenants.loyaltyProgramName,
        loyaltyUnitLabel: tenants.loyaltyUnitLabel,
        loyaltyMode: tenants.loyaltyMode,
        loyaltyIcon: tenants.loyaltyIcon,
        customerPortalTheme: tenants.customerPortalTheme,
        enableStampsCollection: tenants.enableStampsCollection,
        niche: tenants.niche,
        tenantHours: tenants.openingHours,
        hours: storeSettings.openingHours,
        override: storeSettings.isOpenOverride,
        status: tenants.status,
        suspensionReason: tenants.suspensionReason,
        modules: storeSettings.modules,
        dineIn: storeSettings.dineInSettings,
      })
      .from(tenants)
      .leftJoin(storeSettings, eq(storeSettings.tenantId, tenants.id))
      .orderBy(desc(tenants.createdAt)),
    db
      .select({ tenantId: tenantDomains.tenantId, host: tenantDomains.host })
      .from(tenantDomains)
      .where(and(eq(tenantDomains.kind, "STOREFRONT"), eq(tenantDomains.isPrimary, true))),
    db
      .select({ tenantId: adminUsers.tenantId, email: adminUsers.email })
      .from(adminUsers)
      .where(eq(adminUsers.role, "OWNER"))
      .orderBy(asc(adminUsers.createdAt)),
    db.select({ tenantId: orders.tenantId, total: sql<number>`count(*)::int` }).from(orders).groupBy(orders.tenantId),
  ]);
  const countOf = new Map(orderCounts.map((o) => [o.tenantId, o.total]));
  const hostOf = new Map(domains.map((d) => [d.tenantId, d.host]));
  const ownerOf = new Map<string, string>();
  for (const o of owners) if (!ownerOf.has(o.tenantId)) ownerOf.set(o.tenantId, o.email);

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    slug: r.slug,
    primaryColor: r.primaryColor,
    backgroundColor: resolveBackgroundColor(r.theme),
    createdAt: r.createdAt,
    host: hostOf.get(r.id) ?? null,
    isOpen: r.status !== "SUSPENDED" && getStoreStatus({ openingHours: r.hours ?? r.tenantHours, isOpenOverride: r.override ?? null, now }).isOpen,
    suspended: r.status === "SUSPENDED",
    suspensionReason: r.suspensionReason ?? null,
    modules: resolveModules(r.modules, resolveDineInSettings(r.dineIn).enabled),
    loyalty: resolveLoyalty({ name: r.loyaltyProgramName, unitLabel: r.loyaltyUnitLabel, mode: r.loyaltyMode, icon: r.loyaltyIcon }),
    customerPortal: resolveCustomerPortal({ theme: r.customerPortalTheme, enableStampsCollection: r.enableStampsCollection }),
    niche: resolveNiche(r.niche),
    seo: resolveTenantSeo(r.seo),
    ownerEmail: ownerOf.get(r.id) ?? null,
    orderCount: countOf.get(r.id) ?? 0,
    isPlatformDefault: isDefaultTenantSlug(r.slug),
  }));
}

/** Suspende (ou reativa) a loja. A loja padrão da plataforma não pode ser suspensa. */
export async function setTenantSuspension(input: { tenantId: string; suspend: boolean; reason: string | null }): Promise<OperatorResult<{ slug: string }>> {
  const [tenant] = await db.select({ slug: tenants.slug }).from(tenants).where(eq(tenants.id, input.tenantId)).limit(1);
  if (!tenant) return { ok: false, error: "Loja não encontrada." };
  if (input.suspend && isDefaultTenantSlug(tenant.slug)) return { ok: false, error: "A loja padrão da plataforma não pode ser suspensa." };
  await db
    .update(tenants)
    .set({
      status: input.suspend ? "SUSPENDED" : "ACTIVE",
      suspendedAt: input.suspend ? new Date() : null,
      suspensionReason: input.suspend ? input.reason : null,
    })
    .where(eq(tenants.id, input.tenantId));
  return { ok: true, data: { slug: tenant.slug } };
}

/** Slug de uma loja (para o registro do operador). */
export async function tenantSlug(tenantId: string): Promise<string | null> {
  const [row] = await db.select({ slug: tenants.slug }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  return row?.slug ?? null;
}

/**
 * Cria a loja de uma vez: tenant, configurações (módulos, assistente, fidelidade), proprietário e endereço, numa
 * ÚNICA transação (`db.batch`). Qualquer falha desfaz tudo. Não grava produto, categoria nem zona de exemplo.
 */
export async function createTenantAtomic(input: CreateTenantInput): Promise<OperatorResult<{ tenantId: string }>> {
  const [slugTaken] = await db.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, input.slug)).limit(1);
  if (slugTaken) return { ok: false, error: `Já existe uma loja com o slug "${input.slug}".`, field: "slug" };
  const [emailTaken] = await db
    .select({ id: adminUsers.id })
    .from(adminUsers)
    .where(sql`lower(${adminUsers.email}) = ${input.ownerEmail}`)
    .limit(1);
  if (emailTaken) {
    return { ok: false, error: "Este e-mail já pertence a um usuário de outra loja. Cada e-mail vale para uma loja só.", field: "ownerEmail" };
  }
  if (input.host) {
    const [hostTaken] = await db.select({ id: tenantDomains.id }).from(tenantDomains).where(eq(tenantDomains.host, input.host)).limit(1);
    if (hostTaken) return { ok: false, error: `O endereço ${input.host} já pertence a uma loja.`, field: "host" };
  }

  const tenantId = crypto.randomUUID();
  const plan = buildTenantCreationPlan(input, { tenantId, passwordHash: await bcrypt.hash(input.ownerPassword, 10) });
  const statements: PromiseLike<unknown>[] = [
    db.insert(tenants).values(plan.tenant),
    db.insert(storeSettings).values(plan.settings),
    db.insert(adminUsers).values(plan.owner),
  ];
  if (plan.domain) statements.push(db.insert(tenantDomains).values(plan.domain));
  try {
    await db.batch(statements as never);
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, error: "Slug, e-mail ou endereço já em uso por outra loja." };
    throw error;
  }
  return { ok: true, data: { tenantId } };
}

/**
 * Edita a loja: nome, cor, fidelidade, módulos, endereço e (opcional) a senha do proprietário. Tudo numa transação.
 * Quem chama invalida os caches (tag store-config e tenant).
 */
export async function updateTenantAsOperator(input: UpdateTenantInput): Promise<OperatorResult<{ slug: string }>> {
  const [tenant] = await db.select({ id: tenants.id, slug: tenants.slug, theme: tenants.theme }).from(tenants).where(eq(tenants.id, input.tenantId)).limit(1);
  if (!tenant) return { ok: false, error: "Loja não encontrada." };
  const theme = themeWithBackground(tenant.theme, input.backgroundColor);
  const seo = seoFromInput(input);

  if (input.host) {
    const [hostTaken] = await db.select({ tenantId: tenantDomains.tenantId }).from(tenantDomains).where(eq(tenantDomains.host, input.host)).limit(1);
    if (hostTaken && hostTaken.tenantId !== tenant.id) return { ok: false, error: `O endereço ${input.host} já pertence a outra loja.`, field: "host" };
  }

  const [current] = await db
    .select({ id: storeSettings.id, dineIn: storeSettings.dineInSettings })
    .from(storeSettings)
    .where(eq(storeSettings.tenantId, tenant.id))
    .limit(1);
  const { modules, dineInEnabled } = storedModulesFromInput(input);
  const [owner] = input.newOwnerPassword
    ? await db
        .select({ id: adminUsers.id })
        .from(adminUsers)
        .where(and(eq(adminUsers.tenantId, tenant.id), eq(adminUsers.role, "OWNER")))
        .orderBy(asc(adminUsers.createdAt))
        .limit(1)
    : [];
  if (input.newOwnerPassword && !owner) return { ok: false, error: "Esta loja não tem proprietário para trocar a senha." };

  const statements: PromiseLike<unknown>[] = [
    db
      .update(tenants)
      .set({
        name: input.name,
        primaryColor: input.primaryColor,
        ...(theme !== undefined ? { theme } : {}),
        ...(seo !== undefined ? { seo } : {}),
        niche: input.niche,
        loyaltyProgramName: input.loyaltyProgramName.trim(),
        loyaltyUnitLabel: input.loyaltyUnitLabel.trim(),
        loyaltyMode: input.loyaltyMode,
        loyaltyIcon: input.loyaltyIcon,
        ...customerPortalFromInput(input),
      })
      .where(eq(tenants.id, tenant.id)),
    db
      .delete(tenantDomains)
      .where(and(eq(tenantDomains.tenantId, tenant.id), eq(tenantDomains.kind, "STOREFRONT"), eq(tenantDomains.isPrimary, true))),
  ];
  if (input.host) statements.push(db.insert(tenantDomains).values({ tenantId: tenant.id, host: input.host, kind: "STOREFRONT", isPrimary: true }));
  if (current) {
    statements.push(
      db
        .update(storeSettings)
        .set({ modules, dineInSettings: { ...(current.dineIn ?? {}), enabled: dineInEnabled } })
        .where(eq(storeSettings.tenantId, tenant.id)),
    );
  }
  if (owner && input.newOwnerPassword) {
    /* Trocar a senha também derruba as sessões abertas do proprietário (token_version). */
    statements.push(
      db
        .update(adminUsers)
        .set({ passwordHash: await bcrypt.hash(input.newOwnerPassword, 10), tokenVersion: sql`${adminUsers.tokenVersion} + 1` })
        .where(eq(adminUsers.id, owner.id)),
    );
  }

  try {
    await db.batch(statements as never);
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, error: "Esse endereço já está em uso." };
    throw error;
  }
  return { ok: true, data: { slug: tenant.slug } };
}

/**
 * Exclui a loja e, em cascata, tudo o que é dela (uma única instrução; o banco desfaz tudo se algo falhar).
 * Recusa a loja padrão, slug de confirmação errado e loja com pedidos sem a confirmação extra.
 * Arquivos de mídia no R2 (pasta com o id da loja) e o cache da DRE NÃO são apagados aqui.
 */
export async function deleteTenantAsOperator(input: {
  tenantId: string;
  confirmSlug: string;
  includeOrders: boolean;
  defaultSlug: string;
}): Promise<OperatorResult<{ slug: string }>> {
  const [tenant] = await db.select({ id: tenants.id, slug: tenants.slug }).from(tenants).where(eq(tenants.id, input.tenantId)).limit(1);
  if (!tenant) return { ok: false, error: "Loja não encontrada." };
  const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(orders).where(eq(orders.tenantId, tenant.id));

  const check = checkTenantDeletion({
    slug: tenant.slug,
    confirmSlug: input.confirmSlug,
    defaultSlug: input.defaultSlug,
    orderCount: total,
    includeOrders: input.includeOrders,
  });
  if (!check.ok) return { ok: false, error: check.error, field: check.field };

  await db.delete(tenants).where(eq(tenants.id, tenant.id));
  return { ok: true, data: { slug: tenant.slug } };
}
