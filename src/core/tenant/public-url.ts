import { DEFAULT_PLATFORM_BASE_DOMAIN } from "../super-admin/urls";

/**
 * Endereço público do cardápio de uma loja (https://…, sem barra final): o que vai em QR Code de mesa, link de campanha
 * e no botão "Ver cardápio" do painel. Do painel o endereço do navegador NÃO serve (no painel único ele é o da
 * plataforma, não o da loja). Ordem: domínio próprio cadastrado > loja de marca própria (endereço histórico) >
 * `{slug}.{domínio da plataforma}`. Regra pura.
 */
export function storefrontOrigin(input: {
  slug: string;
  defaultSlug: string;
  /** Domínio próprio de cardápio cadastrado (tenant_domains, kind STOREFRONT), se houver. */
  customHost: string | null | undefined;
  baseDomain?: string | null;
  /** Endereço canônico da loja de marca própria (SITE_URL). */
  flagshipUrl: string;
}): string {
  const host = input.customHost?.trim().toLowerCase();
  if (host) return `https://${host}`;
  if (input.slug === input.defaultSlug) return input.flagshipUrl.replace(/\/+$/, "");
  return `https://${input.slug}.${input.baseDomain || DEFAULT_PLATFORM_BASE_DOMAIN}`;
}
