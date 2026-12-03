import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

beforeEach(() => {
  vi.stubEnv("AUTH_SECRET", "x".repeat(40));
  vi.stubEnv("PLATFORM_BASE_DOMAIN", "usebrasko.com.br");
  vi.stubEnv("PLATFORM_PANEL_HOST", "app.usebrasko.com.br");
});
afterEach(() => vi.unstubAllEnvs());

const call = async (url: string, init: { method?: string; cookie?: string } = {}) => {
  const { middleware } = await import("@/middleware");
  return middleware(new NextRequest(url, { method: init.method, headers: init.cookie ? { cookie: init.cookie } : {} }));
};

describe("roteamento de borda no middleware", () => {
  it("usebrasko.com.br e www: / é o site institucional, indexável; o painel vai para o app.", async () => {
    for (const host of ["usebrasko.com.br", "www.usebrasko.com.br"]) {
      const res = await call(`https://${host}/`);
      expect(res.status).toBe(200);
      expect(res.headers.get("X-Robots-Tag")).toBeNull();
      const admin = await call(`https://${host}/admin/pedidos`);
      expect(admin.headers.get("location")).toBe("https://app.usebrasko.com.br/admin/pedidos");
    }
  });

  it("rotas internas saem com noindex em qualquer domínio; o cardápio não", async () => {
    for (const path of ["/checkout", "/garcom", "/api/orders/live", "/pedido/1/pagamento"]) {
      expect((await call(`https://divinoburguer.usebrasko.com.br${path}`)).headers.get("X-Robots-Tag")).toContain("noindex");
    }
    expect((await call("https://divinoburguer.usebrasko.com.br/cardapio")).headers.get("X-Robots-Tag")).toBeNull();
  });

  it("app.usebrasko.com.br: / vai ao login sem sessão e aos pedidos com sessão de operador", async () => {
    const { signAdminToken, ADMIN_COOKIE } = await import("@/infra/auth/session");
    const anon = await call("https://app.usebrasko.com.br/");
    expect(new URL(anon.headers.get("location")!).pathname).toBe("/admin/login");
    const token = await signAdminToken({ userId: "u1", tenantId: "t1", name: "Dono", role: "OWNER", tokenVersion: 0 });
    const logged = await call("https://app.usebrasko.com.br/", { cookie: `${ADMIN_COOKIE}=${token}` });
    expect(new URL(logged.headers.get("location")!).pathname).toBe("/admin/pedidos");
  });

  it("painel.<domínio da loja>: / vai ao login e o cardápio volta ao domínio da loja", async () => {
    const root = await call("https://painel.passaporteburguer.com.br/");
    expect(new URL(root.headers.get("location")!).pathname).toBe("/admin/login");
    const menu = await call("https://painel.passaporteburguer.com.br/cardapio");
    expect(menu.headers.get("location")).toBe("https://passaporteburguer.com.br/cardapio");
    const login = await call("https://painel.passaporteburguer.com.br/admin/login");
    expect(login.status).toBe(200);
    expect(login.headers.get("X-Robots-Tag")).toContain("noindex"); // painel de loja nunca vai ao Google
  });

  it("loja por subdomínio e domínio próprio abrem sem redirecionar", async () => {
    for (const url of ["https://divinoburguer.usebrasko.com.br/", "https://divinoburguer.usebrasko.com.br/cardapio", "https://passaporteburguer.com.br/", "https://www.passaporteburguer.com.br/cardapio"]) {
      expect((await call(url)).status).toBe(200);
    }
  });

  it("webhooks (POST) passam direto em qualquer endereço, sem redirecionar", async () => {
    for (const host of ["usebrasko.com.br", "app.usebrasko.com.br", "passaporteburguer.com.br", "painel.passaporteburguer.com.br"]) {
      for (const path of ["asaas", "whatsapp", "saipos"]) {
        const res = await call(`https://${host}/api/webhooks/${path}`, { method: "POST" });
        expect(res.status).toBe(200);
        expect(res.headers.get("location")).toBeNull();
      }
    }
  });

  it("passa o caminho da URL à página de erro (cabeçalho interno x-pathname) e ignora o que o cliente mandar", async () => {
    const { middleware } = await import("@/middleware");
    const res = await middleware(new NextRequest("https://divinoburguer.usebrasko.com.br/pagina/qualquer", { headers: { "x-pathname": "/admin/forjado" } }));
    expect(res.headers.get("x-middleware-request-x-pathname")).toBe("/pagina/qualquer");
  });
});
