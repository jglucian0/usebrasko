import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ selects: 0 }));

vi.mock("@/infra/db", () => {
  const chain: Record<string, unknown> = {};
  const self = () => chain;
  Object.assign(chain, {
    select: self, from: self, where: self, set: self, update: self, returning: async () => [],
    limit: async () => {
      state.selects++;
      return [];
    },
  });
  return { db: chain };
});
vi.mock("@/infra/whatsapp/notifications", () => ({ notifyOutForDelivery: vi.fn(), notifyReadyForPickup: vi.fn() }));
vi.mock("next/server", async (orig) => ({ ...(await orig<object>()), after: vi.fn() }));

import { POST } from "./route";

const SECRET = "saipos-secret";
const call = (body: object) =>
  POST(
    new Request("http://localhost/api/webhooks/saipos", {
      method: "POST",
      headers: { "x-webhook-secret": SECRET },
      body: JSON.stringify(body),
    }) as never,
  );

beforeEach(() => {
  state.selects = 0;
  vi.stubEnv("SAIPOS_WEBHOOK_SECRET", SECRET);
  vi.stubEnv("SAIPOS_STORE_ID", "123");
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/webhooks/saipos (cod_store)", () => {
  it("evento sem cod_store é ignorado quando SAIPOS_STORE_ID está configurado", async () => {
    expect(await (await call({ event: "CONCLUDED", order_id: "x" })).json()).toMatchObject({ updated: 0, reason: "missing_store" });
    expect(state.selects).toBe(0);
  });

  it("evento de outra loja é ignorado", async () => {
    expect(await (await call({ event: "CONCLUDED", cod_store: "999", order_id: "x" })).json()).toMatchObject({ reason: "other_store" });
    expect(state.selects).toBe(0);
  });

  it("evento da nossa loja segue para a busca da loja padrão (e só dela)", async () => {
    await call({ event: "CONCLUDED", cod_store: "123", order_id: "x" });
    expect(state.selects).toBe(1); // sem a loja padrão no banco de mentira, nenhum pedido é procurado
  });
});
