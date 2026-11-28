import { describe, expect, it } from "vitest";

import {
  ASAAS_API_URL,
  ASAAS_WEBHOOK_EVENTS,
  connectInputSchema,
  credentialSource,
  describeConnection,
  isPublicHttpsUrl,
  last4,
  maskKey,
  normalizeApiKey,
  webhookUrl,
} from "./asaas-connection";

const KEY = "$aact_prod_000MzkwODA2MWY2OGM3MWRlMDU2NWM3MzJlNzZmNGZhZGY6OjAwMDAwMDAwMDAwMDAwMzE1";

describe("normalizeApiKey / schema", () => {
  it("tira espaços e aspas coladas junto", () => {
    expect(normalizeApiKey(`  "${KEY}" \n`)).toBe(KEY);
  });

  it("aceita uma chave completa", () => {
    const r = connectInputSchema.safeParse({ environment: "PRODUCTION", apiKey: ` ${KEY} `, alertEmail: " Dono@Loja.com " });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.apiKey).toBe(KEY);
      expect(r.data.alertEmail).toBe("dono@loja.com");
    }
  });

  it("recusa chave curta, com espaço no meio, ambiente inválido e e-mail inválido", () => {
    expect(connectInputSchema.safeParse({ environment: "PRODUCTION", apiKey: "abc", alertEmail: "a@b.com" }).success).toBe(false);
    expect(connectInputSchema.safeParse({ environment: "PRODUCTION", apiKey: `${KEY.slice(0, 20)} ${KEY.slice(20)}`, alertEmail: "a@b.com" }).success).toBe(false);
    expect(connectInputSchema.safeParse({ environment: "LOCAL", apiKey: KEY, alertEmail: "a@b.com" }).success).toBe(false);
    expect(connectInputSchema.safeParse({ environment: "SANDBOX", apiKey: KEY, alertEmail: "sem-arroba" }).success).toBe(false);
  });
});

describe("URLs fixas por ambiente", () => {
  it("a API é sempre do Asaas (https), nunca digitada", () => {
    expect(ASAAS_API_URL.PRODUCTION).toBe("https://api.asaas.com/v3");
    expect(ASAAS_API_URL.SANDBOX).toBe("https://api-sandbox.asaas.com/v3");
  });
});

describe("chave e webhook", () => {
  it("mostra só o final da chave", () => {
    expect(last4(KEY)).toBe(KEY.slice(-4));
    expect(maskKey("ab12")).toBe("••••••••ab12");
    expect(maskKey("")).toBe("••••••••");
  });

  it("monta o endereço do webhook sem barra duplicada", () => {
    expect(webhookUrl("https://loja.com.br/", "abc123")).toBe("https://loja.com.br/api/webhooks/asaas/abc123");
    expect(webhookUrl("https://loja.com.br", "abc123")).toBe("https://loja.com.br/api/webhooks/asaas/abc123");
  });

  it("só https público serve de webhook", () => {
    expect(isPublicHttpsUrl("https://loja.com.br/x")).toBe(true);
    expect(isPublicHttpsUrl("http://loja.com.br/x")).toBe(false);
    expect(isPublicHttpsUrl("https://localhost:3000/x")).toBe(false);
    expect(isPublicHttpsUrl("https://192.168.0.10/x")).toBe(false);
    expect(isPublicHttpsUrl("lixo")).toBe(false);
  });

  it("escuta os eventos de pagamento, estorno e chargeback que o sistema trata", () => {
    for (const e of ["PAYMENT_RECEIVED", "PAYMENT_CONFIRMED", "PAYMENT_OVERDUE", "PAYMENT_REFUNDED", "PAYMENT_CHARGEBACK_REQUESTED"]) {
      expect(ASAAS_WEBHOOK_EVENTS).toContain(e);
    }
  });
});

describe("describeConnection", () => {
  it("sem linha: precisa conectar", () => {
    expect(describeConnection(null)).toMatchObject({ connected: false, ready: false, nextAction: "CONNECT" });
  });

  it("conta verificada com webhook registrado: pronta", () => {
    const v = describeConnection({ environment: "PRODUCTION", webhookStatus: "REGISTERED", verifiedAt: new Date() });
    expect(v).toMatchObject({ connected: true, ready: true, nextAction: null, environment: "PRODUCTION" });
  });

  it("webhook cadastrado à mão também vale", () => {
    expect(describeConnection({ environment: "SANDBOX", webhookStatus: "MANUAL", verifiedAt: new Date() }).ready).toBe(true);
  });

  it("conectada mas sem webhook: ainda não recebe (falta registrar)", () => {
    const v = describeConnection({ environment: "PRODUCTION", webhookStatus: "FAILED", verifiedAt: new Date() });
    expect(v).toMatchObject({ connected: true, ready: false, nextAction: "REGISTER_WEBHOOK" });
  });

  it("chave nunca verificada: não conta como conectada", () => {
    expect(describeConnection({ environment: "PRODUCTION", webhookStatus: "REGISTERED", verifiedAt: null })).toMatchObject({ connected: false, ready: false, nextAction: "CONNECT" });
  });

  it("valores desconhecidos caem em padrões seguros", () => {
    const v = describeConnection({ environment: "X", webhookStatus: "Y", verifiedAt: new Date() });
    expect(v.environment).toBe("PRODUCTION");
    expect(v.webhookStatus).toBe("PENDING");
  });
});

describe("credentialSource: a conta do operador nunca serve outra loja", () => {
  it("conta própria sempre vence", () => {
    expect(credentialSource({ hasTenantCredentials: true, envConfigured: true, isPlatformTenant: false })).toBe("TENANT");
  });
  it("loja original do operador pode usar a conta do ambiente", () => {
    expect(credentialSource({ hasTenantCredentials: false, envConfigured: true, isPlatformTenant: true })).toBe("PLATFORM_ENV");
  });
  it("outra loja sem conta própria não recebe nada, mesmo com a conta do ambiente configurada", () => {
    expect(credentialSource({ hasTenantCredentials: false, envConfigured: true, isPlatformTenant: false })).toBe("NONE");
  });
  it("sem nada configurado: NONE", () => {
    expect(credentialSource({ hasTenantCredentials: false, envConfigured: false, isPlatformTenant: true })).toBe("NONE");
  });
});
