import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));

beforeAll(() => {
  vi.stubEnv("AUTH_SECRET", "x".repeat(40));
});

const base = { userId: "u1", tenantId: "t1", name: "Ana", role: "OWNER" as const, tokenVersion: 1 };

describe("foto de perfil no token do painel", () => {
  it("vai e volta no token", async () => {
    const { signAdminToken, verifyAdminToken } = await import("./session");
    const token = await signAdminToken({ ...base, avatarUrl: "https://cdn.x/t1/avatar/a.webp" });
    expect((await verifyAdminToken(token))?.avatarUrl).toBe("https://cdn.x/t1/avatar/a.webp");
  });

  it("sem foto (ou token antigo) vem nulo", async () => {
    const { signAdminToken, verifyAdminToken } = await import("./session");
    expect((await verifyAdminToken(await signAdminToken(base)))?.avatarUrl).toBeNull();
    expect((await verifyAdminToken(await signAdminToken({ ...base, avatarUrl: null })))?.avatarUrl).toBeNull();
  });
});
