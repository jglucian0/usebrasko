import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fake, type Query } from "@/test/fake-db";

vi.mock("@/infra/db", async () => (await import("@/test/fake-db")).makeDbModule());
vi.mock("@/infra/db/store-settings", () => ({ loadStoreSettings: async () => null }));
/* Conta da loja do pedido: aqui, a loja padrão usando as variáveis do ambiente. */
vi.mock("@/infra/integrations/store", () => ({
  listSaiposStoreIds: async () => ["loja"],
  loadIntegrations: async (tenantId: string) => {
    const { SAIPOS_PARTNER_ID: partnerId, SAIPOS_SECRET: secret, SAIPOS_STORE_ID: storeId } = process.env;
    return { saipos: tenantId === "loja" && partnerId && secret && storeId ? { partnerId, secret, storeId } : null };
  },
}));

import { cancelOrderOnSaipos, sendOrderToSaipos } from "./saipos";

let orderStatus: string;
let tenantId: string;

beforeEach(() => {
  fake.reset();
  tenantId = "loja";
  vi.stubEnv("SAIPOS_PARTNER_ID", "p");
  vi.stubEnv("SAIPOS_SECRET", "s");
  vi.stubEnv("SAIPOS_STORE_ID", "1");
  vi.stubGlobal("fetch", vi.fn());
  fake.handler = (q: Query) =>
    q.kind === "select" ? [{ tenantId, status: "PENDING", saiposOrderId: null, orderStatus }] : [{ id: "o1" }];
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("trava final do Saipos", () => {
  it.each(["AWAITING_PAYMENT", "CANCELED"])("pedido %s nunca é enviado", async (status) => {
    orderStatus = status;
    const result = await sendOrderToSaipos("o1");
    expect(result).toMatchObject({ ok: false, skipped: true });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("loja sem Saipos próprio", () => {
  it("o pedido dela nunca vai para a conta de outra loja", async () => {
    tenantId = "outra";
    orderStatus = "RECEIVED";
    expect(await sendOrderToSaipos("o1")).toMatchObject({ ok: false, skipped: true });
    expect(await cancelOrderOnSaipos("outra", "sp-1")).toMatchObject({ ok: false, unsupported: true });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("cancelOrderOnSaipos", () => {
  const reply = (cancel: Response) =>
    vi.mocked(fetch).mockImplementation(async (url) =>
      String(url).endsWith("/auth") ? Response.json({ token: "tok", expires_in: 3600 }) : cancel,
    );

  it("POST /cancel-order com order_id e cod_store; { status: true } => ok", async () => {
    reply(Response.json({ status: true }));
    expect(await cancelOrderOnSaipos("loja", "sp-1")).toEqual({ ok: true });
    const call = vi.mocked(fetch).mock.calls.find(([u]) => String(u).endsWith("/cancel-order"))!;
    expect(call[1]).toMatchObject({ method: "POST", headers: expect.objectContaining({ Authorization: "tok" }) });
    expect(JSON.parse(String(call[1]!.body))).toEqual({ order_id: "sp-1", cod_store: "1" });
  });

  it("HTTP 400 ou status:false => ok:false (cai em ação manual)", async () => {
    reply(Response.json({}, { status: 400 }));
    expect(await cancelOrderOnSaipos("loja", "sp-1")).toMatchObject({ ok: false });
    reply(Response.json({ status: false }));
    expect(await cancelOrderOnSaipos("loja", "sp-1")).toMatchObject({ ok: false });
  });

  it("sem configuração do Saipos => unsupported, sem chamada de rede", async () => {
    vi.stubEnv("SAIPOS_PARTNER_ID", "");
    expect(await cancelOrderOnSaipos("loja", "sp-1")).toMatchObject({ ok: false, unsupported: true });
    expect(fetch).not.toHaveBeenCalled();
  });
});
