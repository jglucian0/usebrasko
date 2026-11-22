import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  turnstile: vi.fn(),
  neonLimit: vi.fn(),
  guard: vi.fn(),
  tenant: vi.fn(),
}));

vi.mock("@/infra/db", async () => (await import("@/test/fake-db")).makeDbModule());
vi.mock("@/infra/security/turnstile", () => ({ verifyTurnstile: m.turnstile }));
vi.mock("@/infra/security/rate-limit", () => ({
  enforceRateLimit: m.neonLimit,
  getClientIp: (h: Headers) => h.get("cf-connecting-ip") ?? "unknown",
  tooManyRequests: (s: number) => new Response(null, { status: 429, headers: { "Retry-After": String(s) } }),
}));
vi.mock("@/infra/auth/otp-guard", () => ({ guardOtpSend: m.guard }));
vi.mock("@/infra/tenant/resolve", () => ({ getTenantRef: m.tenant }));
vi.mock("@/infra/whatsapp/client", () => ({ sendAuthTemplate: vi.fn() }));

import { fake } from "@/test/fake-db";

import { POST } from "./route";

let seq = 0;
/** Cada teste usa telefone/IP próprios: o limitador em memória é do módulo. */
function call(over: { phone?: string; ip?: string; token?: string } = {}) {
  seq++;
  const phone = over.phone ?? `4399${String(1000000 + seq)}`.slice(0, 11);
  return POST(
    new Request("http://localhost/api/auth/whatsapp/init", {
      method: "POST",
      headers: { "cf-connecting-ip": over.ip ?? `10.0.0.${seq}`, "content-type": "application/json" },
      body: JSON.stringify({ phone, turnstileToken: over.token ?? "tok" }),
    }),
  );
}

beforeEach(() => {
  fake.reset();
  m.turnstile.mockReset().mockResolvedValue({ ok: true });
  m.neonLimit.mockReset().mockResolvedValue(null);
  m.guard.mockReset().mockResolvedValue({ ok: true });
  m.tenant.mockReset().mockResolvedValue({ id: "t1" });
  vi.stubEnv("STORE_WHATSAPP", "5543999990000");
  vi.stubEnv("WHATSAPP_OTP_DELIVERY", "window");
});

describe("POST /api/auth/whatsapp/init: barreiras antes do banco", () => {
  it("Turnstile reprovado: 403 sem tocar no Neon, na Meta nem no limitador do banco", async () => {
    m.turnstile.mockResolvedValue({ ok: false, error: "humano?" });
    const res = await call();
    expect(res.status).toBe(403);
    expect(fake.queries).toHaveLength(0);
    expect(m.neonLimit).not.toHaveBeenCalled();
    expect(m.tenant).not.toHaveBeenCalled();
  });

  it("4ª tentativa do mesmo telefone em 10 min: 429 sem Turnstile e sem banco", async () => {
    const phone = "43988887777";
    for (let i = 0; i < 3; i++) await call({ phone, ip: `9.9.9.${i}` });
    m.turnstile.mockClear();
    m.neonLimit.mockClear();
    fake.reset();
    const res = await call({ phone, ip: "9.9.9.99" });
    expect(res.status).toBe(429);
    expect(m.turnstile).not.toHaveBeenCalled();
    expect(m.neonLimit).not.toHaveBeenCalled();
    expect(fake.queries).toHaveLength(0);
  });

  it("o mesmo IP em telefones diferentes tem teto (bots varrendo números), sem tocar no banco", async () => {
    const ip = "8.8.8.8";
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) statuses.push((await call({ phone: `43977${String(100000 + i)}`, ip })).status);
    expect(statuses.slice(-1)[0]).toBe(429);
    expect(statuses.filter((s) => s === 429).length).toBeGreaterThan(0);
  });

  it("requisição válida segue para o fluxo normal (banco)", async () => {
    await call();
    expect(m.turnstile).toHaveBeenCalledTimes(1);
    expect(fake.queries.length).toBeGreaterThan(0);
  });
});
