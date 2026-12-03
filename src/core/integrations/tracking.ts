/**
 * Onde o Pixel e o Analytics podem rodar. Regra PURA, usada no navegador. Nunca na área da equipe/operador, nem em
 * endereço que carrega um segredo (link assinado do WhatsApp, carrinho salvo, QR de mesa): a URL iria para terceiros.
 */
const BLOCKED_PREFIXES = ["/admin", "/super-admin", "/garcom", "/entregador", "/api", "/mesa", "/carrinho", "/cardapio-rapido", "/completar-cadastro"];

export function isTrackableLocation(pathname: string, search: string = ""): boolean {
  if (BLOCKED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return false;
  return !new URLSearchParams(search).has("token");
}

/** Endereço que pode ser informado a terceiros: sem `token`. */
export function trackableUrl(href: string): string {
  const url = new URL(href);
  url.searchParams.delete("token");
  return url.toString();
}
