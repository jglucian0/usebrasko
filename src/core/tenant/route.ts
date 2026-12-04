import { PLATFORM_REWRITES } from "../platform-site/routes";
import { classifyHost, type HostConfig } from "./host";

/**
 * Roteamento de borda por endereço (matriz oficial). Regra PURA: o middleware só pergunta o que fazer e executa.
 *
 *  - usebrasko.com.br / www:  site institucional (indexável): `/`, `/termos` e `/privacidade` são reescritos para o
 *                             grupo (marketing); `/login` e as áreas internas vão para o endereço do painel.
 *  - app.usebrasko.com.br:    `/` leva ao login (ou aos pedidos, com sessão).
 *  - <slug>.usebrasko.com.br e domínio próprio: o cardápio e as áreas da loja abrem no próprio endereço.
 *  - painel.<domínio da loja>: `/` leva ao login/pedidos; as páginas do cardápio voltam ao domínio da loja.
 *
 * `/api/*` (webhooks do Asaas, WhatsApp e Saipos, crons, agente de impressão) NUNCA é redirecionado: um 301/307 em
 * POST externo derruba a entrega.
 */

export type EdgeRoute = { action: "next" } | { action: "redirect"; to: string } | { action: "rewrite"; to: string };

const LOGIN = "/admin/login";
const ORDERS = "/admin/pedidos";

/** Áreas internas: no domínio raiz da plataforma elas moram no endereço do painel. */
const INTERNAL_PREFIXES = ["/admin", "/super-admin", "/garcom", "/entregador"];
/** Páginas do cardápio: no endereço do painel de uma loja elas voltam ao domínio da loja. */
const STOREFRONT_PREFIXES = ["/cardapio", "/checkout", "/mesa", "/carrinho"];

function startsWithSegment(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`) || (prefix === "/cardapio" && pathname.startsWith("/cardapio-rapido"));
}

export function resolveEdgeRoute(input: {
  host: string;
  pathname: string;
  search?: string;
  protocol?: string;
  config: HostConfig;
  /** Há sessão operacional válida? Só importa para a página inicial dos endereços de painel. */
  hasSession: boolean;
}): EdgeRoute {
  const { pathname, config } = input;
  const search = input.search ?? "";
  const protocol = (input.protocol ?? "https").replace(/:$/, "");

  if (pathname.startsWith("/api/") || pathname.startsWith("/_next/")) return { action: "next" };

  const target = classifyHost(input.host, config);
  const home = input.hasSession ? ORDERS : LOGIN;

  switch (target.kind) {
    case "PLATFORM_ROOT": {
      if (config.panelHost) {
        const panel = `${protocol}://${config.panelHost}`;
        if (pathname === "/login") return { action: "redirect", to: `${panel}${LOGIN}` };
        if (INTERNAL_PREFIXES.some((p) => startsWithSegment(pathname, p))) return { action: "redirect", to: `${panel}${pathname}${search}` };
      }
      /* O endereço interno não é uma segunda URL pública: volta ao endereço limpo. */
      const publicPath = Object.keys(PLATFORM_REWRITES).find((key) => PLATFORM_REWRITES[key] === pathname);
      if (publicPath) return { action: "redirect", to: `${publicPath}${search}` };
      return Object.hasOwn(PLATFORM_REWRITES, pathname) ? { action: "rewrite", to: PLATFORM_REWRITES[pathname] } : { action: "next" };
    }
    case "PANEL":
      return pathname === "/" ? { action: "redirect", to: home } : { action: "next" };
    case "PANEL_OF_DOMAIN": {
      if (pathname === "/") return { action: "redirect", to: home };
      if (STOREFRONT_PREFIXES.some((p) => startsWithSegment(pathname, p))) {
        return { action: "redirect", to: `${protocol}://${target.host}${pathname}${search}` };
      }
      return { action: "next" };
    }
    default:
      return { action: "next" };
  }
}
