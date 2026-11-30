/** Qual loja atende cada tipo de endereço, com SQL real (PGlite). */
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { tenantDomains, tenants } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());
vi.mock("next/cache", () => ({ unstable_cache: (fn: () => unknown) => fn }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

import { lookupTenantByTarget } from "./resolve";

let padrao: string;
let outra: string;

beforeEach(async () => {
  await resetTestDb();
  const { db } = await getTestDb();
  padrao = await seedTenant(db);
  outra = await seedTenant(db);
  await db.update(tenants).set({ slug: "padrao" }).where(eq(tenants.id, padrao));
  await db.update(tenants).set({ slug: "loja2" }).where(eq(tenants.id, outra));
  await db.insert(tenantDomains).values([
    { tenantId: padrao, host: "passaporteburguer.com.br", isPrimary: true },
    { tenantId: outra, host: "pedidos.loja2.com.br", isPrimary: true },
  ]);
});

describe("lookupTenantByTarget", () => {
  it("subdomínio da plataforma resolve pelo slug", async () => {
    expect((await lookupTenantByTarget({ kind: "SUBDOMAIN", slug: "loja2" }, "padrao"))?.id).toBe(outra);
  });

  it("subdomínio de uma loja que não existe não cai na loja padrão", async () => {
    expect(await lookupTenantByTarget({ kind: "SUBDOMAIN", slug: "fantasma" }, "padrao")).toBeNull();
  });

  it("domínio próprio resolve pela tabela de endereços", async () => {
    expect((await lookupTenantByTarget({ kind: "DOMAIN", host: "pedidos.loja2.com.br" }, "padrao"))?.id).toBe(outra);
    expect((await lookupTenantByTarget({ kind: "DOMAIN", host: "passaporteburguer.com.br" }, "padrao"))?.id).toBe(padrao);
  });

  it("domínio desconhecido cai na loja padrão, ou em nada no modo estrito", async () => {
    expect((await lookupTenantByTarget({ kind: "DOMAIN", host: "localhost" }, "padrao"))?.id).toBe(padrao);
    expect(await lookupTenantByTarget({ kind: "DOMAIN", host: "localhost" }, "padrao", true)).toBeNull();
  });

  it("painel.<domínio> resolve a loja dona do domínio e nunca cai na padrão", async () => {
    expect((await lookupTenantByTarget({ kind: "PANEL_OF_DOMAIN", host: "pedidos.loja2.com.br" }, "padrao"))?.id).toBe(outra);
    expect(await lookupTenantByTarget({ kind: "PANEL_OF_DOMAIN", host: "desconhecido.com.br" }, "padrao")).toBeNull();
  });

  it("domínio raiz da plataforma não tem loja", async () => {
    expect(await lookupTenantByTarget({ kind: "PLATFORM_ROOT" }, "padrao")).toBeNull();
  });

  it("painel da plataforma e endereço reservado não têm loja", async () => {
    expect(await lookupTenantByTarget({ kind: "PANEL" }, "padrao")).toBeNull();
    expect(await lookupTenantByTarget({ kind: "UNKNOWN" }, "padrao")).toBeNull();
  });

  it("sem host usa a loja padrão", async () => {
    expect((await lookupTenantByTarget({ kind: "NONE" }, "padrao"))?.id).toBe(padrao);
  });

  it("o mesmo endereço não pode pertencer a duas lojas", async () => {
    const { db } = await getTestDb();
    await expect(db.insert(tenantDomains).values({ tenantId: outra, host: "passaporteburguer.com.br" })).rejects.toBeTruthy();
  });
});
