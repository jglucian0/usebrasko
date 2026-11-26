import { beforeAll, describe, expect, it } from "vitest";

import { sign, signAdminToken, verify, verifyAdminToken } from "./session";

beforeAll(() => {
  process.env.AUTH_SECRET = "x".repeat(40);
});

describe("isolamento entre o painel, o entregador e o app do garçom", () => {
  it("o token de garçom NÃO vale como sessão do painel nem do entregador", async () => {
    const token = await sign("waiter", "w1", { tenantId: "t1", name: "Carlos", tv: 0 }, 3600);
    expect(await verifyAdminToken(token)).toBeNull();
    expect(await verify("courier", token)).toBeNull();
  });

  it("o token do painel e o do entregador NÃO abrem o app do garçom", async () => {
    const admin = await signAdminToken({ userId: "u1", tenantId: "t1", name: "Dono", role: "OWNER", tokenVersion: 0 });
    const courier = await sign("courier", "c1", { tenantId: "t1", name: "João", tv: 0 }, 3600);
    expect(await verify("waiter", admin)).toBeNull();
    expect(await verify("waiter", courier)).toBeNull();
  });

  it("o token de garçom é válido para o próprio app e adulterado/expirado é recusado", async () => {
    const token = await sign("waiter", "w1", { tenantId: "t1", name: "Carlos", tv: 2 }, 3600);
    const payload = await verify("waiter", token);
    expect(payload?.sub).toBe("w1");
    expect(payload?.tv).toBe(2);
    expect(await verify("waiter", `${token}x`)).toBeNull();
    expect(await verify("waiter", await sign("waiter", "w1", { tenantId: "t1", name: "C", tv: 0 }, -10))).toBeNull();
  });
});
