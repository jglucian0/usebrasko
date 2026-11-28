/**
 * Conta Asaas por loja com SQL real (PGlite): chave cifrada, webhook com token só em hash, conexão incompleta que
 * não cobra, isolamento entre lojas e a conta do operador que NUNCA serve outra loja.
 */
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { customers, tenantPaymentCredentials, tenants } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { seedOrder, seedPayment, seedProduct, seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());

import { AsaasNotConfiguredError, getAsaasAccountScope } from "./account-scope";
import { confirmManualWebhook, connectAsaasAccount, retryWebhookRegistration } from "./connect";
import { resolveTenantAsaasAccount, runInTenantAsaasAccount } from "./tenant-account";
import { sha256Hex } from "./webhook-auth";
import { processAsaasWebhook } from "./webhook-processor";

const API_KEY = "$aact_prod_000MzkwODA2MWY2OGM3MWRlMDU2NWM3MzJlNzZmNGZhZGY6OjAwMDAwMDAwMDAwMDAwMzE1";
type Call = { url: string; method: string; headers: Record<string, string>; body: Record<string, unknown> | undefined };

let tenantId: string;
let calls: Call[];
let respond: (c: Call) => { status?: number; json?: unknown };

beforeEach(async () => {
  await resetTestDb();
  const { db } = await getTestDb();
  tenantId = await seedTenant(db);
  calls = [];
  respond = () => ({ json: {} });
  vi.stubEnv("PAYMENTS_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://loja.exemplo.com.br");
  vi.stubEnv("ASAAS_API_URL", "");
  vi.stubEnv("ASAAS_API_KEY", "");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      const call: Call = { url, method: init.method ?? "GET", headers: init.headers as Record<string, string>, body: init.body ? JSON.parse(init.body as string) : undefined };
      calls.push(call);
      const r = respond(call);
      const status = r.status ?? 200;
      return { ok: status < 400, status, json: async () => r.json ?? {} } as Response;
    }),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const input = { environment: "PRODUCTION" as const, apiKey: API_KEY, alertEmail: "dono@loja.com" };

async function row() {
  const { db } = await getTestDb();
  const [r] = await db.select().from(tenantPaymentCredentials).where(eq(tenantPaymentCredentials.tenantId, tenantId));
  return r;
}

describe("conectar a conta Asaas da loja", () => {
  it("valida a chave, guarda CIFRADA e registra o webhook com um token que só existe em hash", async () => {
    const result = await connectAsaasAccount(tenantId, input);
    expect(result).toEqual({ ok: true, webhook: "REGISTERED" });

    const saved = await row();
    expect(saved.apiKeyEncrypted).not.toContain(API_KEY);
    expect(saved.apiKeyEncrypted.startsWith("v1.")).toBe(true);
    expect(saved.apiKeyLast4).toBe(API_KEY.slice(-4));
    expect(saved.webhookStatus).toBe("REGISTERED");

    const balance = calls.find((c) => c.url.endsWith("/finance/balance"))!;
    expect(balance.url.startsWith("https://api.asaas.com/v3")).toBe(true);
    expect(balance.headers.access_token).toBe(API_KEY);

    const hook = calls.find((c) => c.url.endsWith("/webhooks"))!;
    expect(hook.body?.url).toBe(`https://loja.exemplo.com.br/api/webhooks/asaas/${saved.webhookKey}`);
    expect(hook.body?.email).toBe("dono@loja.com");
    // O token enviado ao Asaas tem o hash guardado; o token em si não está no banco.
    expect(sha256Hex(hook.body?.authToken as string)).toBe(saved.webhookTokenHash);
    expect(JSON.stringify(saved)).not.toContain(hook.body?.authToken as string);
  });

  it("usa o ambiente de testes quando escolhido", async () => {
    await connectAsaasAccount(tenantId, { ...input, environment: "SANDBOX" });
    expect(calls[0].url.startsWith("https://api-sandbox.asaas.com/v3")).toBe(true);
  });

  it("chave recusada pelo Asaas: não grava nada e explica em linguagem simples", async () => {
    respond = () => ({ status: 401, json: { errors: [{ code: "invalid_access_token", description: "x" }] } });
    const result = await connectAsaasAccount(tenantId, input);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain("não aceitou esta chave");
      expect(result.error).not.toContain(API_KEY);
    }
    expect(await row()).toBeUndefined();
  });

  it("sem chave de proteção configurada: não grava", async () => {
    vi.stubEnv("PAYMENTS_ENCRYPTION_KEY", "");
    vi.stubEnv("FISCAL_ENCRYPTION_KEY", "");
    const result = await connectAsaasAccount(tenantId, input);
    expect(result.ok).toBe(false);
    expect(await row()).toBeUndefined();
  });

  it("webhook não registrou: devolve o endereço e o token UMA vez para cadastro manual; enquanto isso não cobra", async () => {
    respond = (c) => (c.url.endsWith("/webhooks") ? { status: 400, json: { errors: [{ code: "x", description: "URL inválida" }] } } : { json: {} });
    const result = await connectAsaasAccount(tenantId, input);
    expect(result.ok && result.webhook === "MANUAL_NEEDED").toBe(true);
    if (!(result.ok && result.webhook === "MANUAL_NEEDED")) return;

    const saved = await row();
    expect(saved.webhookStatus).toBe("FAILED");
    expect(sha256Hex(result.manual.token)).toBe(saved.webhookTokenHash);
    expect(result.manual.url).toContain(saved.webhookKey);

    // Conexão incompleta: cobrar deixaria o pedido sem baixa.
    expect(await resolveTenantAsaasAccount(tenantId)).toEqual({ source: "NONE", reason: "INCOMPLETE" });
    await expect(runInTenantAsaasAccount(tenantId, async () => "ok")).rejects.toBeInstanceOf(AsaasNotConfiguredError);

    // O dono cadastrou à mão: libera.
    expect(await confirmManualWebhook(tenantId)).toBe(true);
    const resolved = await resolveTenantAsaasAccount(tenantId);
    expect(resolved.source).toBe("TENANT");
  });

  it("endereço local (http/localhost) não tenta registrar: cai no manual", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://localhost:3000");
    const result = await connectAsaasAccount(tenantId, input);
    expect(result.ok && result.webhook === "MANUAL_NEEDED").toBe(true);
    expect(calls.some((c) => c.url.endsWith("/webhooks"))).toBe(false);
  });

  it("nova tentativa gera token novo e, funcionando, libera a loja", async () => {
    respond = (c) => (c.url.endsWith("/webhooks") ? { status: 400, json: {} } : { json: {} });
    await connectAsaasAccount(tenantId, input);
    const before = (await row()).webhookTokenHash;

    respond = () => ({ json: {} });
    const retry = await retryWebhookRegistration(tenantId, "dono@loja.com");
    expect(retry).toEqual({ ok: true, webhook: "REGISTERED" });
    const after = await row();
    expect(after.webhookStatus).toBe("REGISTERED");
    expect(after.webhookTokenHash).not.toBe(before);
    expect((await resolveTenantAsaasAccount(tenantId)).source).toBe("TENANT");
  });

  it("reconectar limpa os cadastros de cliente da conta antiga", async () => {
    const { db } = await getTestDb();
    await db.insert(customers).values({ tenantId, name: "Ana", phone: "44999991111", asaasCustomerId: "cus_antigo" });
    await connectAsaasAccount(tenantId, input);
    const [c] = await db.select({ id: customers.asaasCustomerId }).from(customers).where(eq(customers.tenantId, tenantId));
    expect(c.id).toBeNull();
  });
});

describe("uso da conta da loja", () => {
  it("dentro do escopo, o Asaas aponta para a chave DA LOJA (decifrada só em memória)", async () => {
    await connectAsaasAccount(tenantId, input);
    const account = await runInTenantAsaasAccount(tenantId, async () => getAsaasAccountScope());
    expect(account).toEqual({ baseUrl: "https://api.asaas.com/v3", apiKey: API_KEY });
    expect(getAsaasAccountScope()).toBeUndefined();
  });

  it("loja que não conectou NÃO usa a conta do operador, mesmo com ASAAS_API_KEY configurada", async () => {
    vi.stubEnv("ASAAS_API_URL", "https://api.asaas.com/v3");
    vi.stubEnv("ASAAS_API_KEY", "chave-do-operador");
    expect(await resolveTenantAsaasAccount(tenantId)).toEqual({ source: "NONE", reason: "NOT_CONNECTED" });
    await expect(runInTenantAsaasAccount(tenantId, async () => "ok")).rejects.toBeInstanceOf(AsaasNotConfiguredError);
  });

  it("a loja original do operador continua usando a conta do ambiente", async () => {
    const { db } = await getTestDb();
    const [t] = await db.insert(tenants).values({ name: "Passaporte", slug: "passaporteburguer", openingHours: {} as never }).returning({ id: tenants.id });
    vi.stubEnv("ASAAS_API_URL", "https://api.asaas.com/v3");
    vi.stubEnv("ASAAS_API_KEY", "chave-do-operador");
    expect(await resolveTenantAsaasAccount(t.id)).toEqual({ source: "PLATFORM_ENV" });
    expect(await runInTenantAsaasAccount(t.id, async () => getAsaasAccountScope())).toBeUndefined();
  });

  it("a conta própria vence a do ambiente, até na loja original", async () => {
    const { db } = await getTestDb();
    const [t] = await db.insert(tenants).values({ name: "Passaporte", slug: "passaporteburguer", openingHours: {} as never }).returning({ id: tenants.id });
    vi.stubEnv("ASAAS_API_URL", "https://api.asaas.com/v3");
    vi.stubEnv("ASAAS_API_KEY", "chave-do-operador");
    await connectAsaasAccount(t.id, input);
    expect((await resolveTenantAsaasAccount(t.id)).source).toBe("TENANT");
  });
});

describe("webhook por loja só enxerga os pagamentos da própria loja", () => {
  it("evento autenticado como a loja A não toca no pagamento da loja B", async () => {
    const { db } = await getTestDb();
    const tenantB = await seedTenant(db);
    const product = await seedProduct(db, tenantB, "X-Burger", 3000);
    const order = await seedOrder(db, tenantB, { status: "AWAITING_PAYMENT", items: [{ productId: product, quantity: 1 }] });
    await seedPayment(db, order.id, 3000, "RECEIVED");
    const [pay] = await db.select({ id: (await import("@/infra/db/schema")).payments.providerPaymentId }).from((await import("@/infra/db/schema")).payments);

    const request = {
      json: async () => ({ id: "evt_1", event: "PAYMENT_RECEIVED", payment: { id: pay.id, externalReference: order.id, value: 30, status: "RECEIVED" } }),
      headers: new Headers(),
      url: "https://x/api/webhooks/asaas/k",
    } as never;

    const res = await processAsaasWebhook(request, async () => ({ tenantId }));
    const body = await res.json();
    expect(body.ignored).toBe("unknown_payment");

    const res2 = await processAsaasWebhook({ ...(request as object), json: async () => ({ id: "evt_2", event: "PAYMENT_RECEIVED", payment: { id: pay.id, externalReference: order.id, value: 30, status: "RECEIVED" } }) } as never, async () => ({ tenantId: tenantB }));
    expect((await res2.json()).ignored).not.toBe("unknown_payment");
  });
});
