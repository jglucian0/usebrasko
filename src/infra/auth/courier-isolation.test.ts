import { beforeAll, describe, expect, it } from "vitest";

import { sign, signAdminToken, verify, verifyAdminToken } from "./session";

beforeAll(() => {
  process.env.AUTH_SECRET = "x".repeat(40);
});

describe("isolamento entre o painel e o app do entregador", () => {
  it("o token de entregador NÃO vale como sessão do painel", async () => {
    const courierToken = await sign("courier", "11111111-1111-4111-8111-111111111111", { tenantId: "t1", name: "João", tv: 0 }, 3600);
    expect(await verifyAdminToken(courierToken)).toBeNull();
  });

  it("o token do painel (dono/cozinha) NÃO abre o app do entregador", async () => {
    const adminToken = await signAdminToken({ userId: "u1", tenantId: "t1", name: "Dono", role: "OWNER", tokenVersion: 0 });
    expect(await verify("courier", adminToken)).toBeNull();
  });

  it("o token de entregador é válido para o próprio app", async () => {
    const token = await sign("courier", "c1", { tenantId: "t1", name: "João", tv: 3 }, 3600);
    const payload = await verify("courier", token);
    expect(payload?.sub).toBe("c1");
    expect(payload?.tv).toBe(3);
  });

  it("token adulterado ou expirado é recusado", async () => {
    const token = await sign("courier", "c1", { tenantId: "t1", name: "João", tv: 0 }, 3600);
    expect(await verify("courier", `${token}x`)).toBeNull();
    const expired = await sign("courier", "c1", { tenantId: "t1", name: "João", tv: 0 }, -10);
    expect(await verify("courier", expired)).toBeNull();
  });
});
