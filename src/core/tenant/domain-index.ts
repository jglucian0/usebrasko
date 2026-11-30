import { normalizeHost, type HostTarget } from "./host";

/**
 * Índice de endereços das lojas: um mapa pequeno (slug + domínios de cada loja) guardado em cache (R2 via OpenNext,
 * tag `tenant`). Resolver o endereço de cada requisição (bot, cardápio, domínio inválido) lê SÓ este mapa: não acorda
 * o Neon, e um endereço que nenhuma loja reconhece vira 404 sem nenhuma consulta. Regra pura.
 */
export type DomainIndexEntry = { id: string; slug: string; name: string; hosts: string[] };
export type DomainIndex = { tenants: DomainIndexEntry[] };

export type TenantRefLike = { id: string; slug: string; name: string };

/** Monta o índice a partir das linhas do banco (domínios normalizados e sem repetição). */
export function buildDomainIndex(
  tenantRows: Array<{ id: string; slug: string; name: string; customDomain?: string | null }>,
  domainRows: Array<{ tenantId: string; host: string }>,
): DomainIndex {
  const hostsOf = new Map<string, Set<string>>();
  const add = (tenantId: string, host: string | null | undefined) => {
    const h = normalizeHost(host);
    if (!h) return;
    const set = hostsOf.get(tenantId) ?? new Set<string>();
    set.add(h);
    hostsOf.set(tenantId, set);
  };
  for (const t of tenantRows) add(t.id, t.customDomain);
  for (const d of domainRows) add(d.tenantId, d.host);
  return { tenants: tenantRows.map((t) => ({ id: t.id, slug: t.slug, name: t.name, hosts: [...(hostsOf.get(t.id) ?? [])] })) };
}

/**
 * Qual loja atende o endereço, usando só o índice.
 *  - painel único, domínio raiz da plataforma e endereço reservado: nenhuma loja;
 *  - `<slug>.<base>`: a loja do slug (inexistente = nenhuma, nunca cai na padrão);
 *  - domínio próprio e `painel.<domínio>`: a loja dona do domínio. Domínio desconhecido cai na loja padrão (localhost,
 *    workers.dev) a menos que `strict`; o `painel.` de um domínio desconhecido nunca cai na padrão.
 */
export function findTenantInIndex(index: DomainIndex, target: HostTarget, defaultSlug: string, strict = false): TenantRefLike | null {
  const pick = (e: DomainIndexEntry | undefined): TenantRefLike | null => (e ? { id: e.id, slug: e.slug, name: e.name } : null);
  const bySlug = (slug: string) => pick(index.tenants.find((t) => t.slug === slug));
  switch (target.kind) {
    case "PANEL":
    case "PLATFORM_ROOT":
    case "UNKNOWN":
      return null;
    case "NONE":
      return bySlug(defaultSlug);
    case "SUBDOMAIN":
      return bySlug(target.slug);
    case "PANEL_OF_DOMAIN":
      return pick(index.tenants.find((t) => t.hosts.includes(target.host)));
    case "DOMAIN": {
      const found = pick(index.tenants.find((t) => t.hosts.includes(target.host)));
      if (found) return found;
      return strict ? null : bySlug(defaultSlug);
    }
  }
}
