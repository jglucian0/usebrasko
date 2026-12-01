import { describe, expect, it } from "vitest";

import { assertSafeForDataReset, checkCriticalEnv, resolveAppEnv } from "./app-env";

const full = {
  DATABASE_URL: "postgres://u:p@dev-host.neon.tech/db",
  AUTH_SECRET: "x".repeat(32),
  NEXT_PUBLIC_APP_URL: "https://dev.usebrasko.com.br",
  R2_ACCOUNT_ID: "a",
  R2_ACCESS_KEY_ID: "b",
  R2_SECRET_ACCESS_KEY: "c",
  R2_BUCKET_NAME: "brasko-dev",
  R2_PUBLIC_URL: "https://cdn-dev.usebrasko.com.br",
  CRON_SECRET: "s",
  ASAAS_API_URL: "https://api-sandbox.asaas.com/v3",
  ASAAS_API_KEY: "k",
  TURNSTILE_SECRET_KEY: "t",
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: "t",
  WHATSAPP_PHONE_NUMBER_ID: "1",
  WHATSAPP_ACCESS_TOKEN: "tok",
};

describe("resolveAppEnv", () => {
  it("usa APP_ENV quando válido", () => expect(resolveAppEnv({ APP_ENV: "Staging" })).toBe("staging"));
  it("build de produção sem APP_ENV = production", () => expect(resolveAppEnv({ NODE_ENV: "production" })).toBe("production"));
  it("sem nada = development", () => expect(resolveAppEnv({})).toBe("development"));
  it("valor inválido cai no padrão", () => expect(resolveAppEnv({ APP_ENV: "prod" })).toBe("development"));
});

describe("checkCriticalEnv", () => {
  it("staging completo e isolado passa", () => expect(checkCriticalEnv({ ...full, APP_ENV: "staging" }).ok).toBe(true));
  it("lista o que falta sem expor valores", () => {
    const r = checkCriticalEnv({ APP_ENV: "staging", DATABASE_URL: "postgres://segredo@h/db" });
    expect(r.ok).toBe(false);
    expect(r.problems.join(" ")).toContain("AUTH_SECRET");
    expect(r.problems.join(" ")).not.toContain("segredo");
  });
  it("produção com Asaas sandbox é barrada", () => {
    const r = checkCriticalEnv({ ...full, APP_ENV: "production", R2_BUCKET_NAME: "brasko-media" });
    expect(r.problems.some((p) => p.includes("SANDBOX"))).toBe(true);
  });
  it("produção com Asaas sandbox passa só com ALLOW_ASAAS_SANDBOX=1 (fase de testes)", () => {
    const base = { ...full, APP_ENV: "production", R2_BUCKET_NAME: "brasko-media" };
    expect(checkCriticalEnv({ ...base, ALLOW_ASAAS_SANDBOX: "1" }).ok).toBe(true);
    expect(checkCriticalEnv({ ...base, ALLOW_ASAAS_SANDBOX: "true" }).ok).toBe(false);
    expect(checkCriticalEnv({ ...base, ALLOW_ASAAS_SANDBOX: "0" }).ok).toBe(false);
  });
  it("a permissão de sandbox não afeta as outras travas (variável faltando continua reprovando)", () => {
    const r = checkCriticalEnv({ ...full, APP_ENV: "production", R2_BUCKET_NAME: "brasko-media", ALLOW_ASAAS_SANDBOX: "1", AUTH_SECRET: "" });
    expect(r.ok).toBe(false);
  });
  it("staging com Asaas real e bucket de produção é barrado", () => {
    const r = checkCriticalEnv({ ...full, APP_ENV: "staging", ASAAS_API_URL: "https://api.asaas.com/v3", R2_BUCKET_NAME: "brasko-media" });
    expect(r.problems).toHaveLength(2);
  });
  it("Worker (staging) não exige NEXT_PUBLIC_*, que só existem no build", () => {
    const { NEXT_PUBLIC_APP_URL: _a, NEXT_PUBLIC_TURNSTILE_SITE_KEY: _b, ...runtime } = full;
    expect(checkCriticalEnv({ ...runtime, APP_ENV: "staging" }).ok).toBe(true);
  });
  it("development só exige o básico", () => {
    expect(checkCriticalEnv({ DATABASE_URL: full.DATABASE_URL, AUTH_SECRET: full.AUTH_SECRET, NEXT_PUBLIC_APP_URL: "http://localhost:3000" }).ok).toBe(true);
  });
});

describe("assertSafeForDataReset", () => {
  it("barra APP_ENV=production", () => expect(() => assertSafeForDataReset({ appEnv: "production", databaseUrl: "postgres://a@x/db" })).toThrow());
  it("barra o mesmo host do banco de produção", () =>
    expect(() => assertSafeForDataReset({ appEnv: "development", databaseUrl: "postgres://a@prod.neon.tech/db", productionDatabaseUrl: "postgres://b@prod.neon.tech/db2" })).toThrow(/PRODUÇÃO/));
  it("libera banco de desenvolvimento", () =>
    expect(() => assertSafeForDataReset({ appEnv: undefined, databaseUrl: "postgres://a@dev.neon.tech/db", productionDatabaseUrl: "postgres://b@prod.neon.tech/db" })).not.toThrow());
});
