/**
 * Scale-to-zero: o endereço de cada requisição (bot, cardápio, domínio inválido) é resolvido pelo índice em cache.
 * O banco é lido UMA vez para montar o índice; depois, mesmo endereço inexistente não gera consulta.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { tenantDomains, tenants } from "@/infra/db/schema";

const state = vi.hoisted(() => ({ reads: 0, host: "", cache: new Map<string, unknown>() }));

vi.mock("next/cache", () => ({
  // Imita o cache do OpenNext: executa uma vez por chave e reaproveita.
  unstable_cache: (fn: () => Promise<unknown>, keys: string[]) => async () => {
    const key = keys.join("|");
    if (!state.cache.has(key)) state.cache.set(key, await fn());
    return state.cache.get(key);
  },
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-tenant-host": state.host }) }));
vi.mock("@/infra/db", () => ({
  db: {
    select: () => ({
      from: (table: unknown) => {
        state.reads++;
        if (table === tenants) return Promise.resolve([{ id: "t1", slug: "passaporteburguer", name: "Passaporte Burguer", customDomain: null }]);
        if (table === tenantDomains) return Promise.resolve([{ tenantId: "t1", host: "passaporteburguer.com.br" }]);
        return Promise.resolve([]);
      },
    }),
  },
}));

import { getTenantRef } from "./resolve";

beforeEach(() => {
  state.reads = 0;
  state.cache.clear();
  vi.stubEnv("PLATFORM_BASE_DOMAIN", "usebrasko.com.br");
  vi.stubEnv("PLATFORM_PANEL_HOST", "app.usebrasko.com.br");
  vi.stubEnv("DEFAULT_TENANT_SLUG", "passaporteburguer");
});

const resolve = async (host: string) => {
  state.host = host;
  return getTenantRef();
};

describe("getTenantRef com índice em cache", () => {
  it("resolve subdomínio, domínio próprio e painel.<domínio> com UMA leitura do banco no total", async () => {
    expect((await resolve("passaporteburguer.usebrasko.com.br"))?.id).toBe("t1");
    expect((await resolve("passaporteburguer.com.br"))?.id).toBe("t1");
    expect((await resolve("www.passaporteburguer.com.br"))?.id).toBe("t1");
    expect((await resolve("painel.passaporteburguer.com.br"))?.id).toBe("t1");
    expect(state.reads).toBe(2); // as duas tabelas do índice, uma vez
  });

  it("subdomínio inexistente vira nenhuma loja (404) sem consultar o banco de novo", async () => {
    await resolve("passaporteburguer.usebrasko.com.br"); // aquece o índice
    const before = state.reads;
    for (const host of ["naoexiste.usebrasko.com.br", "outra.usebrasko.com.br", "naoexiste.usebrasko.com.br"]) {
      expect(await resolve(host)).toBeNull();
    }
    expect(state.reads).toBe(before);
  });

  it("painel único e domínio raiz da plataforma nem leem o índice", async () => {
    expect(await resolve("app.usebrasko.com.br")).toBeNull();
    expect(await resolve("usebrasko.com.br")).toBeNull();
    expect(await resolve("www.usebrasko.com.br")).toBeNull();
    expect(state.reads).toBe(0);
  });
});
