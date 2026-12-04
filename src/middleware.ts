import { NextResponse, type NextRequest } from "next/server";

import { classifyHost, normalizeHost, parseHostConfig } from "@/core/tenant/host";
import { isPrivatePath } from "@/core/seo/private-paths";
import { resolveEdgeRoute } from "@/core/tenant/route";
import { ADMIN_COOKIE, verifyAdminToken } from "@/infra/auth/session";
import { SUPER_ADMIN_COOKIE, verifySuperAdminToken } from "@/infra/auth/super-admin-session";
import { defaultTenantSlug } from "@/core/tenant/default-tenant";

const ADMIN_LOGIN_PATH = "/admin/login";
/** Recuperação de senha: pública (quem esqueceu a senha não tem sessão). */
const ADMIN_RECOVER_PATH = "/admin/recuperar-senha";

function isProtectedApi(pathname: string): boolean {
  return pathname.startsWith("/api/admin/") || pathname.startsWith("/api/upload/");
}

function isAdminPage(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

/** Área do operador da plataforma: sessão própria, separada da dos lojistas. */
const SUPER_ADMIN_LOGIN_PATH = "/super-admin/login";

function isSuperAdminPage(pathname: string): boolean {
  return pathname === "/super-admin" || pathname.startsWith("/super-admin/");
}

function isSuperAdminApi(pathname: string): boolean {
  return pathname.startsWith("/api/super-admin/");
}

const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** Webhooks são servidor-a-servidor (sem Origin) e se autenticam por assinatura/segredo. */
function skipsCsrfCheck(pathname: string): boolean {
  /* O agente de impressão da loja não é um navegador (sem Origin) e se autentica pela chave no cabeçalho. */
  return pathname.startsWith("/api/webhooks/") || pathname.startsWith("/api/print-agent/");
}

/** CSRF: em métodos que alteram estado, o Origin tem de ser o próprio host. */
function isSameOrigin(request: NextRequest): boolean {
  const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "").toLowerCase();
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      return new URL(origin).host.toLowerCase() === host;
    } catch {
      return false;
    }
  }
  /* Sem Origin: só vale se o navegador declara requisição do mesmo site. */
  const site = request.headers.get("sec-fetch-site");
  return site === "same-origin" || site === "none";
}

/**
 * O painel da plataforma e os endereços listados em NOINDEX_HOSTS (lojas de teste, por exemplo) nunca vão para o
 * Google. Roda no edge: só regra pura e variáveis de ambiente, sem banco.
 */
function shouldNoIndex(host: string): boolean {
  const kind = classifyHost(host, parseHostConfig(process.env)).kind;
  if (kind === "PANEL" || kind === "PANEL_OF_DOMAIN") return true;
  const listed = (process.env.NOINDEX_HOSTS ?? "")
    .split(",")
    .map((h) => normalizeHost(h))
    .filter(Boolean);
  return listed.includes(normalizeHost(host));
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (
    pathname.startsWith("/api/") &&
    UNSAFE_METHODS.has(request.method) &&
    !skipsCsrfCheck(pathname) &&
    !isSameOrigin(request)
  ) {
    return NextResponse.json({ error: "Origem não permitida." }, { status: 403 });
  }

  /* Roteamento por endereço (domínio raiz da plataforma, painel único, painel.<domínio da loja>). /api/* nunca é
     redirecionado: webhooks externos fazem POST e não seguem redirecionamento. */
  const requestHost = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? request.nextUrl.host).split(":")[0].toLowerCase();
  const edge = resolveEdgeRoute({
    host: requestHost,
    pathname,
    search: request.nextUrl.search,
    protocol: request.nextUrl.protocol,
    config: parseHostConfig(process.env),
    hasSession: pathname === "/" ? Boolean(await verifyAdminToken(request.cookies.get(ADMIN_COOKIE)?.value)) : false,
  });
  if (edge.action === "redirect") return NextResponse.redirect(new URL(edge.to, request.url), 307);

  /* Resolução de tenant: host (domínio customizado) + slug padrão do ambiente.
     A consulta ao banco ocorre nas camadas seguintes (cache), nunca no edge. */
  const headers = new Headers(request.headers);
  const host = requestHost;
  headers.set("x-tenant-host", host);
  /* O not-found do Next não recebe o caminho: este cabeçalho interno deixa a página de erro saber se é painel ou cardápio. */
  headers.set("x-pathname", pathname);
  headers.set("x-tenant-slug", defaultTenantSlug());
  /* Headers internos nunca vêm do cliente: só este middleware os define, abaixo, a partir da sessão verificada. */
  for (const name of ["x-tenant-id", "x-admin-user-id", "x-admin-role"]) headers.delete(name);

  /* Operador da plataforma: nenhuma sessão de lojista abre estas rotas. */
  if ((isSuperAdminPage(pathname) && pathname !== SUPER_ADMIN_LOGIN_PATH) || isSuperAdminApi(pathname)) {
    const operator = await verifySuperAdminToken(request.cookies.get(SUPER_ADMIN_COOKIE)?.value);
    if (!operator) {
      if (isSuperAdminApi(pathname)) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
      return NextResponse.redirect(new URL(SUPER_ADMIN_LOGIN_PATH, request.url));
    }
  }

  const needsAuth =
    (isAdminPage(pathname) && pathname !== ADMIN_LOGIN_PATH && pathname !== ADMIN_RECOVER_PATH) || isProtectedApi(pathname);
  const isLogin = pathname === ADMIN_LOGIN_PATH;

  if (needsAuth || isLogin) {
    const session = await verifyAdminToken(request.cookies.get(ADMIN_COOKIE)?.value);

    if (needsAuth && !session) {
      if (isProtectedApi(pathname)) {
        return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
      }
      const loginUrl = new URL(ADMIN_LOGIN_PATH, request.url);
      return NextResponse.redirect(loginUrl);
    }

    /* Quem já tem sessão é levado ao painel pela PÁGINA de login, que confere no banco. Aqui só há o cookie
       assinado: um cookie de usuário apagado/revogado mandaria /admin -> /admin/login -> /admin sem fim. */
    if (session) {
      headers.set("x-tenant-id", session.tenantId);
      headers.set("x-admin-user-id", session.userId);
      headers.set("x-admin-role", session.role);
    }
  }

  let response: NextResponse;
  if (edge.action === "rewrite") {
    /* Site institucional: o endereço no navegador não muda. */
    const target = request.nextUrl.clone();
    target.pathname = edge.to;
    response = NextResponse.rewrite(target, { request: { headers } });
  } else {
    response = NextResponse.next({ request: { headers } });
  }
  if (shouldNoIndex(host) || isPrivatePath(pathname)) response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico)$).*)"],
};
