/** Conferência do código OTP digitado: certo segue o fluxo, errado (inclusive quase certo) é recusado. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const otp = vi.hoisted(() => ({
  row: { id: "otp-1", phone: "5544999998888", code: "123456", verified: false, expiresAt: new Date(Date.now() + 60_000), createdAt: new Date() },
}));

vi.mock("@/infra/db", () => ({
  db: {
    select: () => ({ from: () => ({ where: () => ({ orderBy: () => ({ limit: async () => [otp.row] }) }) }) }),
    delete: () => ({ where: () => Object.assign(Promise.resolve([]), { returning: async () => [] }) }),
  },
}));
vi.mock("@/infra/security/rate-limit", () => ({
  enforceRateLimit: async () => null,
  checkRateLimit: async () => ({ allowed: true, remaining: 4, retryAfterSeconds: 0 }),
}));
vi.mock("@/infra/auth/otp-guard", () => ({ registerWrongCode: async () => ({ locked: false }) }));
vi.mock("@/infra/auth/customer-session", () => ({ createCustomerSession: vi.fn() }));
vi.mock("@/infra/auth/account", async () => ({
  ...(await vi.importActual<object>("@/infra/auth/account")),
  findCustomerByPhone: async () => null,
}));
vi.mock("@/infra/tenant/resolve", () => ({ getTenantRef: async () => ({ id: "t1" }) }));

import { POST } from "./route";

const call = (code: string) =>
  POST(new Request("https://loja.test/api/auth/whatsapp/check", { method: "POST", body: JSON.stringify({ phone: "44999998888", code }) }));

beforeEach(() => vi.unstubAllEnvs());

describe("POST /api/auth/whatsapp/check (código digitado)", () => {
  it("código certo passa da conferência e segue para o consumo único", async () => {
    const res = await call("123456");
    expect(await res.json()).toEqual({ status: "pending" });
  });

  it("código errado, mesmo parecido, é recusado com 400", async () => {
    for (const wrong of ["123457", "000000", "654321"]) {
      const res = await call(wrong);
      expect(res.status).toBe(400);
    }
  });
});
