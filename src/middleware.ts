import { NextResponse, type NextRequest } from "next/server";

import { classifyHost, normalizeHost, parseHostConfig } from "@/core/tenant/host";
import { ADMIN_COOKIE, verifyAdminToken } from "@/infra/auth/session";

const ADMIN_LOGIN_PATH = "/admin/login";

function isProtectedApi(pathname: string): boolean {
  return pathname.startsWith("/api/admin/") || pathname.startsWith("/api/upload/");
}

function isAdminPage(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/");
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
  if (classifyHost(host, parseHostConfig(process.env)).kind === "PANEL") return true;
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

  /* Resolução de tenant: host (domínio customizado) + slug padrão do ambiente.
     A consulta ao banco ocorre nas camadas seguintes (cache), nunca no edge. */
  const headers = new Headers(request.headers);
  const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "")
    .split(":")[0]
    .toLowerCase();
  headers.set("x-tenant-host", host);
  headers.set("x-tenant-slug", process.env.DEFAULT_TENANT_SLUG ?? "passaporteburguer");
  /* Headers internos nunca vêm do cliente: só este middleware os define, abaixo, a partir da sessão verificada. */
  for (const name of ["x-tenant-id", "x-admin-user-id", "x-admin-role"]) headers.delete(name);

  const needsAuth =
    (isAdminPage(pathname) && pathname !== ADMIN_LOGIN_PATH) || isProtectedApi(pathname);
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

  const response = NextResponse.next({ request: { headers } });
  if (shouldNoIndex(host)) response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico)$).*)"],
};
