/**
 * Qual loja (ou o painel da plataforma) atende um endereço? Regra PURA, sem banco: roda no middleware e no resolvedor.
 *
 *  - PANEL:     o painel único da plataforma (ex.: app.brasko.com.br). A loja vem da sessão do usuário, não do endereço.
 *  - SUBDOMAIN: {slug}.{domínio base} (ex.: loja1.brasko.com.br). A loja é o slug.
 *  - DOMAIN:    qualquer outro endereço: domínio próprio de uma loja, procurado na tabela `tenant_domains`.
 *  - PLATFORM_ROOT:     o domínio raiz da plataforma (usebrasko.com.br e www.): site institucional da Brasko.
 *  - PANEL_OF_DOMAIN:   `painel.<domínio da loja>`: painel operacional de uma loja com domínio próprio. `host` é o
 *                       domínio da loja (sem o "painel."), o mesmo que a tabela `tenant_domains` guarda.
 *  - UNKNOWN:   pertence ao domínio base mas não é loja (api, subdomínio reservado ou aninhado).
 *  - NONE:      sem Host na requisição.
 */

export type HostConfig = {
  /** Domínio base das lojas (ex.: "brasko.com.br"; em desenvolvimento, "localhost"). Nulo = sem subdomínio por loja. */
  baseDomain: string | null;
  /** Endereço do painel único (ex.: "app.brasko.com.br"). Nulo = sem painel da plataforma. */
  panelHost: string | null;
};

export type HostTarget =
  | { kind: "PANEL" }
  | { kind: "SUBDOMAIN"; slug: string }
  | { kind: "DOMAIN"; host: string }
  | { kind: "PLATFORM_ROOT" }
  | { kind: "PANEL_OF_DOMAIN"; host: string }
  | { kind: "UNKNOWN" }
  | { kind: "NONE" };

/** Subdomínios que a plataforma guarda para si: nunca viram slug de loja. */
export const RESERVED_SUBDOMAINS: readonly string[] = [
  "app",
  "www",
  "api",
  "admin",
  "painel",
  "mail",
  "smtp",
  "cdn",
  "static",
  "assets",
  "status",
  "suporte",
  "ajuda",
  "blog",
  "docs",
  "pedidos",
  "brasko",
];

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,28})[a-z0-9]$/;

/** Prefixo do painel operacional num domínio próprio (painel.minhaloja.com.br). */
export const PANEL_PREFIX = "painel.";

/** Slug válido para loja: 3 a 30 caracteres, minúsculas, números e hífen (não nas pontas), fora dos reservados. */
export function isValidTenantSlug(slug: string): boolean {
  return SLUG_RE.test(slug) && !RESERVED_SUBDOMAINS.includes(slug);
}

/** Minúsculas, sem porta, sem ponto final e sem "www.". */
export function normalizeHost(raw: string | null | undefined): string {
  const host = (raw ?? "").trim().toLowerCase().split(":")[0].replace(/\.$/, "");
  return host.replace(/^www\./, "");
}

export function classifyHost(raw: string | null | undefined, config: HostConfig): HostTarget {
  const host = normalizeHost(raw);
  if (!host) return { kind: "NONE" };

  if (config.panelHost && host === normalizeHost(config.panelHost)) return { kind: "PANEL" };

  const base = config.baseDomain ? normalizeHost(config.baseDomain) : "";
  if (base) {
    /* O domínio raiz é o site da plataforma. Em desenvolvimento ("localhost") ele é só o endereço local: cai na loja padrão. */
    if (host === base) return base === "localhost" ? { kind: "DOMAIN", host } : { kind: "PLATFORM_ROOT" };
    if (host.endsWith(`.${base}`)) {
      const label = host.slice(0, -(base.length + 1));
      return isValidTenantSlug(label) ? { kind: "SUBDOMAIN", slug: label } : { kind: "UNKNOWN" };
    }
  }

  /* painel.<domínio da loja>: o painel dela; o domínio da loja (sem o prefixo) é que identifica a loja. */
  if (host.startsWith(PANEL_PREFIX)) {
    const storeHost = host.slice(PANEL_PREFIX.length);
    if (storeHost.includes(".")) return { kind: "PANEL_OF_DOMAIN", host: storeHost };
  }

  return { kind: "DOMAIN", host };
}

/** Lê PLATFORM_BASE_DOMAIN e PLATFORM_PANEL_HOST do ambiente. */
export function parseHostConfig(env: Record<string, string | undefined>): HostConfig {
  const baseDomain = normalizeHost(env.PLATFORM_BASE_DOMAIN);
  const panelHost = normalizeHost(env.PLATFORM_PANEL_HOST);
  return { baseDomain: baseDomain || null, panelHost: panelHost || null };
}

/**
 * O usuário (de uma loja) pode abrir o painel NESTE endereço? No painel único qualquer usuário entra, e a loja vem
 * dele. No endereço de uma loja (subdomínio ou domínio próprio) só entra quem é dessa loja. Endereço sem loja
 * (desconhecido, modo estrito) não aceita login.
 */
export function canLoginOnHost(kind: HostTarget["kind"], hostTenantId: string | null, userTenantId: string): boolean {
  if (kind === "PANEL") return true;
  return hostTenantId !== null && hostTenantId === userTenantId;
}
