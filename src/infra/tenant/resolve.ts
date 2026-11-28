import { eq } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { headers } from "next/headers";

import { classifyHost, parseHostConfig, type HostTarget } from "@/core/tenant/host";
import { db } from "@/infra/db";
import { isUndefinedTable } from "@/infra/db/errors";
import { tenantDomains, tenants } from "@/infra/db/schema";

export type TenantRef = {
  id: string;
  slug: string;
  name: string;
};

const columns = { id: tenants.id, slug: tenants.slug, name: tenants.name };

async function bySlug(slug: string): Promise<TenantRef | null> {
  const [row] = await db.select(columns).from(tenants).where(eq(tenants.slug, slug)).limit(1);
  return row ?? null;
}

async function byDomain(host: string): Promise<TenantRef | null> {
  try {
    const [row] = await db
      .select(columns)
      .from(tenantDomains)
      .innerJoin(tenants, eq(tenants.id, tenantDomains.tenantId))
      .where(eq(tenantDomains.host, host))
      .limit(1);
    return row ?? null;
  } catch (error) {
    /* Migração `db:migrate-tenant-domains` ainda não rodou neste ambiente: usa o domínio antigo da própria loja. */
    if (!isUndefinedTable(error)) throw error;
    const [legacy] = await db.select(columns).from(tenants).where(eq(tenants.customDomain, host)).limit(1);
    return legacy ?? null;
  }
}

/**
 * Qual loja atende este endereço (sem cache). O painel da plataforma não tem loja própria: ela vem da sessão.
 * Endereço que nenhuma loja reconhece cai na loja padrão (`defaultSlug`, o comportamento de sempre em localhost,
 * workers.dev e na loja original), a menos que `strict` esteja ligado, quando vira "nenhuma loja".
 * Endereço do domínio base que não é loja (www, api, aninhado) nunca cai na loja padrão.
 */
export async function lookupTenantByTarget(target: HostTarget, defaultSlug: string, strict = false): Promise<TenantRef | null> {
  switch (target.kind) {
    case "PANEL":
    case "UNKNOWN":
      return null;
    case "NONE":
      return bySlug(defaultSlug);
    case "SUBDOMAIN":
      return bySlug(target.slug);
    case "DOMAIN": {
      const found = await byDomain(target.host);
      if (found) return found;
      return strict ? null : bySlug(defaultSlug);
    }
  }
}

class TenantMiss extends Error {}

/** Endereços sem loja: lembra por alguns segundos para um host qualquer não bater no banco a cada requisição. */
const MISS_TTL_MS = 15_000;
const misses = new Map<string, number>();

/**
 * Resolve a loja da requisição pelo endereço (header `x-tenant-host`, definido no middleware). Só os acertos ficam
 * em cache longo; um endereço ainda sem loja não pode ficar "negado" por horas depois de cadastrado.
 */
export async function getTenantRef(): Promise<TenantRef | null> {
  const h = await headers();
  const target = classifyHost(h.get("x-tenant-host"), parseHostConfig(process.env));
  const defaultSlug = h.get("x-tenant-slug") ?? process.env.DEFAULT_TENANT_SLUG ?? "passaporteburguer";
  const strict = process.env.TENANT_HOST_STRICT === "1";

  if (target.kind === "PANEL" || target.kind === "UNKNOWN") return null;

  const key = JSON.stringify([target, defaultSlug, strict]);
  const missUntil = misses.get(key);
  if (missUntil && missUntil > Date.now()) return null;

  const load = unstable_cache(
    async (): Promise<TenantRef> => {
      const ref = await lookupTenantByTarget(target, defaultSlug, strict);
      if (!ref) throw new TenantMiss();
      return ref;
    },
    ["tenant-ref", key],
    { tags: ["tenant"], revalidate: 3_600 },
  );

  try {
    return await load();
  } catch (error) {
    if (!(error instanceof TenantMiss)) throw error;
    misses.set(key, Date.now() + MISS_TTL_MS);
    return null;
  }
}

/** Tipo do endereço desta requisição (painel único, subdomínio, domínio próprio...). Só regra pura, sem banco. */
export async function getHostTarget(): Promise<HostTarget> {
  const h = await headers();
  return classifyHost(h.get("x-tenant-host"), parseHostConfig(process.env));
}
