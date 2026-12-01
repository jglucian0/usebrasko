import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { formatSuperAdminUser } from "@/core/super-admin/access";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

/* Hash bcrypt de mentira: aqui só se testa a sessão, não a senha. */
const FAKE_HASH = "$2a$10$8IytLfpLpQsVRX/HA3dDX.Nj3YOCqR/q9Ah03t.QC3eP5LLP6Fe7i";
const users = (...emails: string[]) => emails.map((email) => formatSuperAdminUser(email, FAKE_HASH)).join(",");

beforeEach(() => {
  vi.stubEnv("AUTH_SECRET", "x".repeat(40));
  vi.stubEnv("SUPER_ADMIN_USERS", users("dono@brasko.com.br"));
});
afterEach(() => vi.unstubAllEnvs());

const req = (path: string, cookie?: string) =>
  new NextRequest(`https://painel.brasko.com.br${path}`, { headers: cookie ? { cookie } : {} });

describe("sessão do operador", () => {
  it("token de operador vale para o operador da lista", async () => {
    const { signSuperAdminToken, verifySuperAdminToken } = await import("@/infra/auth/super-admin-session");
    expect(await verifySuperAdminToken(await signSuperAdminToken("Dono@brasko.com.br"))).toEqual({ email: "dono@brasko.com.br" });
  });

  it("sessão de lojista NÃO abre o super-admin, e o contrário também não", async () => {
    const { signAdminToken, verifyAdminToken } = await import("@/infra/auth/session");
    const { signSuperAdminToken, verifySuperAdminToken } = await import("@/infra/auth/super-admin-session");
    const owner = await signAdminToken({ userId: "u1", tenantId: "t1", name: "Dono da loja", role: "OWNER", tokenVersion: 0 });
    expect(await verifySuperAdminToken(owner)).toBeNull();
    expect(await verifyAdminToken(await signSuperAdminToken("dono@brasko.com.br"))).toBeNull();
  });

  it("tirar o e-mail da lista derruba o acesso na hora; sem configuração nada abre", async () => {
    const { signSuperAdminToken, verifySuperAdminToken } = await import("@/infra/auth/super-admin-session");
    const token = await signSuperAdminToken("dono@brasko.com.br");
    vi.stubEnv("SUPER_ADMIN_USERS", users("outro@brasko.com.br"));
    expect(await verifySuperAdminToken(token)).toBeNull();
    vi.stubEnv("SUPER_ADMIN_USERS", users("dono@brasko.com.br"));
    expect(await verifySuperAdminToken(token)).not.toBeNull();
    vi.stubEnv("SUPER_ADMIN_USERS", "");
    expect(await verifySuperAdminToken(token)).toBeNull();
  });
});

describe("middleware protege /super-admin", () => {
  it("sem sessão: a página vai ao login do operador e a API responde 401", async () => {
    const { middleware } = await import("@/middleware");
    const page = await middleware(req("/super-admin"));
    expect(page.status).toBe(307);
    expect(new URL(page.headers.get("location")!).pathname).toBe("/super-admin/login");
    const api = await middleware(req("/api/super-admin/lojas"));
    expect(api.status).toBe(401);
  });

  it("sessão de lojista (cookie do painel) é barrada", async () => {
    const { signAdminToken, ADMIN_COOKIE } = await import("@/infra/auth/session");
    const { middleware } = await import("@/middleware");
    const owner = await signAdminToken({ userId: "u1", tenantId: "t1", name: "Dono da loja", role: "OWNER", tokenVersion: 0 });
    const res = await middleware(req("/super-admin", `${ADMIN_COOKIE}=${owner}`));
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get("location")!).pathname).toBe("/super-admin/login");
  });

  it("o login é público e a sessão de operador passa, sempre sem indexação", async () => {
    const { signSuperAdminToken, SUPER_ADMIN_COOKIE } = await import("@/infra/auth/super-admin-session");
    const { middleware } = await import("@/middleware");
    const login = await middleware(req("/super-admin/login"));
    expect(login.status).toBe(200);
    expect(login.headers.get("X-Robots-Tag")).toContain("noindex");
    const ok = await middleware(req("/super-admin", `${SUPER_ADMIN_COOKIE}=${await signSuperAdminToken("dono@brasko.com.br")}`));
    expect(ok.status).toBe(200);
  });
});
