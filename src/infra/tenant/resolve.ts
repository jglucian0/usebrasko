import { unstable_cache } from "next/cache";
import { headers } from "next/headers";

import { buildDomainIndex, findTenantInIndex, type DomainIndex } from "@/core/tenant/domain-index";
import { classifyHost, parseHostConfig, type HostTarget } from "@/core/tenant/host";
import { db } from "@/infra/db";
import { isUndefinedTable } from "@/infra/db/errors";
import { tenantDomains, tenants } from "@/infra/db/schema";
import { defaultTenantSlug } from "@/core/tenant/default-tenant";

export type TenantRef = {
  id: string;
  slug: string;
  name: string;
};

/** Revalida o índice sozinho a cada 15 min; criar/editar loja no /super-admin invalida a tag `tenant` na hora. */
const INDEX_TTL_SECONDS = 900;

/** Lê o mapa slug + domínios de todas as lojas (uma consulta pequena; sem cache). */
export async function loadDomainIndex(): Promise<DomainIndex> {
  const tenantRows = await db.select({ id: tenants.id, slug: tenants.slug, name: tenants.name, customDomain: tenants.customDomain }).from(tenants);
  let domainRows: Array<{ tenantId: string; host: string }> = [];
  try {
    domainRows = await db.select({ tenantId: tenantDomains.tenantId, host: tenantDomains.host }).from(tenantDomains);
  } catch (error) {
    /* Migração `db:migrate-tenant-domains` ainda não rodou neste ambiente: vale só o domínio antigo da própria loja. */
    if (!isUndefinedTable(error)) throw error;
  }
  return buildDomainIndex(tenantRows, domainRows);
}

/**
 * Índice em cache (R2 via OpenNext, tag `tenant`). É o que protege o Neon: bot, cardápio e domínios inválidos
 * resolvem a loja aqui, sem consulta ao banco enquanto o cache estiver quente.
 */
function getCachedDomainIndex(): Promise<DomainIndex> {
  return unstable_cache(loadDomainIndex, ["tenant-domain-index"], { tags: ["tenant"], revalidate: INDEX_TTL_SECONDS })();
}

/**
 * Qual loja atende este endereço, lendo o banco agora (sem cache). O painel da plataforma não tem loja própria: ela
 * vem da sessão. Endereço que nenhuma loja reconhece cai na loja padrão (`defaultSlug`, o comportamento de sempre em
 * localhost, workers.dev e na loja original), a menos que `strict` esteja ligado, quando vira "nenhuma loja".
 * Endereço do domínio base que não é loja (www, api, aninhado) nunca cai na loja padrão.
 */
export async function lookupTenantByTarget(target: HostTarget, defaultSlug: string, strict = false): Promise<TenantRef | null> {
  if (target.kind === "PANEL" || target.kind === "UNKNOWN" || target.kind === "PLATFORM_ROOT") return null;
  return findTenantInIndex(await loadDomainIndex(), target, defaultSlug, strict);
}

/** Resolve a loja da requisição pelo endereço (header `x-tenant-host`, definido no middleware), a partir do índice em cache. */
export async function getTenantRef(): Promise<TenantRef | null> {
  const h = await headers();
  const target = classifyHost(h.get("x-tenant-host"), parseHostConfig(process.env));
  /* Sem loja por definição: nem lê o índice. */
  if (target.kind === "PANEL" || target.kind === "UNKNOWN" || target.kind === "PLATFORM_ROOT") return null;

  const defaultSlug = h.get("x-tenant-slug") ?? defaultTenantSlug();
  const strict = process.env.TENANT_HOST_STRICT === "1";
  return findTenantInIndex(await getCachedDomainIndex(), target, defaultSlug, strict);
}

/** Tipo do endereço desta requisição (painel único, subdomínio, domínio próprio...). Só regra pura, sem banco. */
export async function getHostTarget(): Promise<HostTarget> {
  const h = await headers();
  return classifyHost(h.get("x-tenant-host"), parseHostConfig(process.env));
}
