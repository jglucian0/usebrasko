import bcrypt from "bcryptjs";
import { and, asc, desc, eq, sql } from "drizzle-orm";

import { resolveLoyalty, type LoyaltyProgram } from "@/core/loyalty/program";
import { resolveDineInSettings } from "@/core/store/dine-in-settings";
import { resolveModules, type StoreModules } from "@/core/store/modules";
import { getStoreStatus } from "@/core/store/opening-hours";
import {
  buildTenantCreationPlan,
  storedModulesFromInput,
  type CreateTenantInput,
  type UpdateTenantInput,
} from "@/core/super-admin/tenant-plan";
import { db } from "@/infra/db";
import { isUniqueViolation } from "@/infra/db/errors";
import { adminUsers, storeSettings, tenantDomains, tenants } from "@/infra/db/schema";

/** Gravação do operador: devolve a mensagem em português, sem lançar para erros previstos (duplicidade etc.). */
export type OperatorResult<T = null> = { ok: true; data: T } | { ok: false; error: string; field?: string };

export type TenantOverview = {
  id: string;
  name: string;
  slug: string;
  primaryColor: string;
  createdAt: Date;
  /** Endereço próprio cadastrado (domínio do cliente); nulo = só o endereço da plataforma. */
  host: string | null;
  isOpen: boolean;
  modules: StoreModules;
  loyalty: LoyaltyProgram;
  ownerEmail: string | null;
};

/** Todas as lojas, da mais nova para a mais antiga, com o que o operador precisa ver numa olhada. */
export async function listTenantsOverview(now: Date = new Date()): Promise<TenantOverview[]> {
  const [rows, domains, owners] = await Promise.all([
    db
      .select({
        id: tenants.id,
        name: tenants.name,
        slug: tenants.slug,
        primaryColor: tenants.primaryColor,
        createdAt: tenants.createdAt,
        loyaltyProgramName: tenants.loyaltyProgramName,
        loyaltyUnitLabel: tenants.loyaltyUnitLabel,
        loyaltyMode: tenants.loyaltyMode,
        loyaltyIcon: tenants.loyaltyIcon,
        tenantHours: tenants.openingHours,
        hours: storeSettings.openingHours,
        override: storeSettings.isOpenOverride,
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
  ]);
  const hostOf = new Map(domains.map((d) => [d.tenantId, d.host]));
  const ownerOf = new Map<string, string>();
  for (const o of owners) if (!ownerOf.has(o.tenantId)) ownerOf.set(o.tenantId, o.email);

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    slug: r.slug,
    primaryColor: r.primaryColor,
    createdAt: r.createdAt,
    host: hostOf.get(r.id) ?? null,
    isOpen: getStoreStatus({ openingHours: r.hours ?? r.tenantHours, isOpenOverride: r.override ?? null, now }).isOpen,
    modules: resolveModules(r.modules, resolveDineInSettings(r.dineIn).enabled),
    loyalty: resolveLoyalty({ name: r.loyaltyProgramName, unitLabel: r.loyaltyUnitLabel, mode: r.loyaltyMode, icon: r.loyaltyIcon }),
    ownerEmail: ownerOf.get(r.id) ?? null,
  }));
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
  const [tenant] = await db.select({ id: tenants.id, slug: tenants.slug }).from(tenants).where(eq(tenants.id, input.tenantId)).limit(1);
  if (!tenant) return { ok: false, error: "Loja não encontrada." };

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
        loyaltyProgramName: input.loyaltyProgramName.trim(),
        loyaltyUnitLabel: input.loyaltyUnitLabel.trim(),
        loyaltyMode: input.loyaltyMode,
        loyaltyIcon: input.loyaltyIcon,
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
