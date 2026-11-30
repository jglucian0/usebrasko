/** Endereços prontos de uma loja para o operador copiar (e a instrução de DNS do domínio próprio). Regra pura. */

export const DEFAULT_PLATFORM_BASE_DOMAIN = "usebrasko.com.br";
export const DEFAULT_PLATFORM_PANEL_HOST = "app.usebrasko.com.br";

export type TenantUrl = { label: string; url: string };
export type DnsRecord = { type: "CNAME"; name: string; target: string };

export type TenantUrls = {
  /** Cardápio no endereço automático da plataforma. */
  storefront: TenantUrl;
  /** Painel (login) no endereço único da operação. */
  panel: TenantUrl;
  /** Só com domínio próprio: cardápio e painel no domínio do cliente. */
  custom: TenantUrl[];
  /** Registros que o cliente cria no DNS dele (vazio sem domínio próprio). */
  dns: DnsRecord[];
};

export function tenantUrls(input: { slug: string; host: string | null; baseDomain?: string | null; panelHost?: string | null }): TenantUrls {
  const base = input.baseDomain || DEFAULT_PLATFORM_BASE_DOMAIN;
  const panelHost = input.panelHost || DEFAULT_PLATFORM_PANEL_HOST;
  const target = `${input.slug}.${base}`;
  const host = input.host?.trim() || null;
  return {
    storefront: { label: "Cardápio Brasko", url: `https://${target}` },
    panel: { label: "Painel Admin", url: `https://${panelHost}` },
    custom: host
      ? [
          { label: "Cardápio no domínio do cliente", url: `https://${host}` },
          { label: "Painel no domínio do cliente", url: `https://painel.${host}` },
        ]
      : [],
    dns: host
      ? [
          { type: "CNAME", name: host, target },
          { type: "CNAME", name: `painel.${host}`, target },
        ]
      : [],
  };
}
