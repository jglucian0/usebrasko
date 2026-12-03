import { beforeEach, describe, expect, it, vi } from "vitest";

import { fake } from "@/test/fake-db";

vi.mock("@/infra/db", async () => (await import("@/test/fake-db")).makeDbModule());

vi.mock("@/infra/super-admin/webhook-refusal", () => ({ noteWebhookRefusal: async () => {} }));

import { sha256Hex } from "./webhook-auth";
import { authorizeTenantWebhook } from "./webhook-tenant-auth";

const KEY = "k3y_ABCDEFGHIJKLMNOPQRSTUV";
const TOKEN = "token-secreto-da-loja-a";

function request(key: string, token: string | null) {
  return {
    url: `https://loja.com.br/api/webhooks/asaas/${key}`,
    headers: new Headers(token ? { "asaas-access-token": token } : {}),
  } as never;
}

beforeEach(() => {
  fake.reset();
  fake.handler = (q) => (q.table === "tenant_payment_credentials" ? [{ tenantId: "tenant-a", hash: sha256Hex(TOKEN) }] : []);
});

describe("authorizeTenantWebhook", () => {
  it("chave e token certos: devolve a loja", async () => {
    expect(await authorizeTenantWebhook(request(KEY, TOKEN))).toEqual({ tenantId: "tenant-a" });
  });

  it("token errado ou ausente: recusa", async () => {
    expect(await authorizeTenantWebhook(request(KEY, "outro"))).toBeNull();
    expect(await authorizeTenantWebhook(request(KEY, null))).toBeNull();
  });

  it("chave que não existe: recusa mesmo com um token válido de outra loja", async () => {
    fake.handler = () => [];
    expect(await authorizeTenantWebhook(request(KEY, TOKEN))).toBeNull();
  });

  it("chave em formato inválido nem consulta o banco", async () => {
    expect(await authorizeTenantWebhook(request("curta", TOKEN))).toBeNull();
    expect(await authorizeTenantWebhook(request("../etc/passwd", TOKEN))).toBeNull();
    expect(fake.queries).toHaveLength(0);
  });
});
