import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("ADMIN_COOKIE", () => {
  it("em produção usa o prefixo __Host-", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.resetModules();
    expect((await import("./session")).ADMIN_COOKIE).toBe("__Host-admin_token");
  });

  it("fora de produção (HTTP local) mantém o nome simples", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.resetModules();
    expect((await import("./session")).ADMIN_COOKIE).toBe("admin_token");
  });
});

describe("token admin carrega a versão da sessão", () => {
  it("assina e verifica tokenVersion (ausente em token antigo = 0)", async () => {
    vi.stubEnv("AUTH_SECRET", "x".repeat(40));
    vi.resetModules();
    const { signAdminToken, verifyAdminToken } = await import("./session");
    const base = { userId: "u", tenantId: "t", name: "N", role: "OWNER" as const };
    expect((await verifyAdminToken(await signAdminToken({ ...base, tokenVersion: 4 })))?.tokenVersion).toBe(4);
    expect((await verifyAdminToken(await signAdminToken(base)))?.tokenVersion).toBe(0);
  });
});
