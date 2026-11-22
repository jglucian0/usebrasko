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
