/**
 * Login e recuperação de senha do painel: se o banco de limites cair, a tentativa é NEGADA (falha fechada), em vez de
 * liberar força bruta sem limite. O mock de `checkRateLimit` imita o comportamento real: com o banco fora, só quem
 * pediu `failClosed` é negado.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const spies = vi.hoisted(() => ({ findAdminByEmail: vi.fn(), requestReset: vi.fn(), confirmReset: vi.fn() }));

vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, set: () => undefined }) }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/infra/security/rate-limit", () => ({
  getClientIp: () => "1.1.1.1",
  checkRateLimit: async (opts: { failClosed?: boolean }) => ({ allowed: !opts.failClosed, remaining: 0, retryAfterSeconds: 60 }),
}));
vi.mock("@/infra/auth/admin-lookup", () => ({ findAdminByEmail: spies.findAdminByEmail }));
vi.mock("@/infra/auth/admin-recovery", () => ({ requestAdminPasswordReset: spies.requestReset, confirmAdminPasswordReset: spies.confirmReset }));
vi.mock("@/infra/auth/active-session", () => ({ invalidateAdminActiveCache: vi.fn(), revokeAdminSessions: vi.fn() }));
vi.mock("@/infra/auth/session", () => ({ clearAdminSessionCookie: vi.fn(), getAdminSession: vi.fn(), setAdminSessionCookie: vi.fn() }));
vi.mock("@/infra/tenant/resolve", () => ({ getHostTarget: async () => ({ kind: "PANEL" }), getTenantRef: async () => null }));

import { confirmAdminReset, loginAdmin, requestAdminReset } from "./auth";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};

beforeEach(() => Object.values(spies).forEach((fn) => fn.mockReset()));

describe("limites do painel com o banco de limites fora do ar", () => {
  it("login: nega com 'muitas tentativas' e nem consulta o usuário", async () => {
    const result = await loginAdmin(null, form({ email: "dono@loja.com", password: "senha-qualquer-123" }));
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining("Muitas tentativas") });
    expect(spies.findAdminByEmail).not.toHaveBeenCalled();
  });

  it("pedir código de recuperação: nega e não emite código", async () => {
    const result = await requestAdminReset({ step: "REQUEST", email: "" }, form({ email: "dono@loja.com" }));
    expect(result).toMatchObject({ step: "REQUEST", error: expect.stringContaining("Muitas tentativas") });
    expect(spies.requestReset).not.toHaveBeenCalled();
  });

  it("confirmar código de recuperação: nega e não troca a senha", async () => {
    const result = await confirmAdminReset(
      { step: "CONFIRM", email: "dono@loja.com" },
      form({ email: "dono@loja.com", code: "123456", password: "uma-senha-nova-forte" }),
    );
    expect(result).toMatchObject({ step: "CONFIRM", error: expect.stringContaining("Muitas tentativas") });
    expect(spies.confirmReset).not.toHaveBeenCalled();
  });
});
