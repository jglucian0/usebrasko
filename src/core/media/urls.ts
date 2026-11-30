/**
 * URLs de mídia (fotos de produto, logos, banners, avatares). Regra PURA.
 *
 * A mídia mora no bucket público da plataforma (`brasko-media`), servido por `cdn.usebrasko.com.br`. Durante e depois da
 * migração o CDN antigo (`cdn.passaporteburguer.com.br`) continua válido: as chaves são as mesmas nos dois buckets, então
 * URL já gravada no banco não quebra. Domínios próprios de CDN entram por `MEDIA_EXTRA_HOSTS` (lista separada por vírgula).
 */

export const PLATFORM_MEDIA_HOST = "cdn.usebrasko.com.br";
export const LEGACY_MEDIA_HOSTS: readonly string[] = ["cdn.passaporteburguer.com.br"];

function hostOf(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value.includes("://") ? value : `https://${value}`).host.toLowerCase();
  } catch {
    return null;
  }
}

/** Todos os hosts de mídia aceitos: o configurado em `R2_PUBLIC_URL`, o da plataforma, o antigo e os extras. */
export function acceptedMediaHosts(input: { publicBase?: string | null; extraHosts?: string | null } = {}): string[] {
  const extras = (input.extraHosts ?? "")
    .split(",")
    .map((h) => hostOf(h.trim()))
    .filter((h): h is string => Boolean(h));
  const all = [hostOf(input.publicBase), PLATFORM_MEDIA_HOST, ...LEGACY_MEDIA_HOSTS, ...extras].filter((h): h is string => Boolean(h));
  return [...new Set(all)];
}

/** A URL é https e de um host de mídia nosso? (nunca um endereço qualquer digitado ou forjado) */
export function isAcceptedMediaUrl(url: string, input: { publicBase?: string | null; extraHosts?: string | null } = {}): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && acceptedMediaHosts(input).includes(parsed.host.toLowerCase());
  } catch {
    return false;
  }
}

/** Origens (esquema + host) para a política de segurança de conteúdo (imagens). */
export function mediaOrigins(input: { publicBase?: string | null; extraHosts?: string | null } = {}): string[] {
  return acceptedMediaHosts(input).map((h) => `https://${h}`);
}

/** Troca o CDN antigo pelo da plataforma, mantendo caminho e parâmetros. Qualquer outra URL volta igual. */
export function toPlatformMediaUrl(url: string | null | undefined): string | null | undefined {
  if (!url) return url;
  try {
    const parsed = new URL(url);
    if (!LEGACY_MEDIA_HOSTS.includes(parsed.host.toLowerCase())) return url;
    parsed.host = PLATFORM_MEDIA_HOST;
    return parsed.toString();
  } catch {
    return url;
  }
}

/** Chave do objeto no bucket (caminho sem a barra inicial) de uma URL de mídia nossa; nulo se não for. */
export function mediaKeyOf(url: string | null | undefined, input: { publicBase?: string | null; extraHosts?: string | null } = {}): string | null {
  if (!url || !isAcceptedMediaUrl(url, input)) return null;
  const key = decodeURIComponent(new URL(url).pathname.replace(/^\/+/, ""));
  return key || null;
}
