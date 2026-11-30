/**
 * Criação e edição de loja pelo operador com SQL real (PGlite): tudo numa transação, sem dados de exemplo, e
 * duplicidade (inclusive a que aparece no meio da gravação) não deixa meia loja para trás.
 */
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createTenantSchema, updateTenantSchema } from "@/core/super-admin/tenant-plan";
import { adminUsers, categories, deliveryZones, products, storeSettings, tenantDomains, tenants } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());

import { createTenantAtomic, listTenantsOverview, updateTenantAsOperator } from "./tenants";

const base = {
  name: "Burger do Zé",
  slug: "burger-ze",
  loyaltyProgramName: "Pontos",
  loyaltyUnitLabel: "pontos",
  loyaltyMode: "CASHBACK",
  loyaltyIcon: "coins",
  ownerName: "Zé",
  ownerEmail: "ze@exemplo.com",
  ownerPassword: "senha-forte-1",
};
const input = (over: Record<string, unknown> = {}) => createTenantSchema.parse({ ...base, ...over });

beforeEach(async () => {
  await resetTestDb();
});

describe("createTenantAtomic", () => {
  it("cria loja, configurações e proprietário sem nenhum dado de exemplo", async () => {
    const { db } = await getTestDb();
    const result = await createTenantAtomic(input({ moduleMarketing: true, assistantName: "Bia", host: "loja.exemplo.com.br" }));
    expect(result.ok).toBe(true);
    const tenantId = (result as { data: { tenantId: string } }).data.tenantId;

    const [tenant] = await db.select().from(tenants).where(eq(tenants.id, tenantId));
    expect(tenant).toMatchObject({ slug: "burger-ze", whiteLabel: false, loyaltyMode: "CASHBACK", loyaltyIcon: "coins", primaryColor: "#FF5A1F" });
    const [settings] = await db.select().from(storeSettings).where(eq(storeSettings.tenantId, tenantId));
    expect(settings.modules).toEqual({ marketing: true, erpFinance: false });
    expect(settings.assistant).toEqual({ name: "Bia" });
    const [owner] = await db.select().from(adminUsers).where(eq(adminUsers.tenantId, tenantId));
    expect(owner.role).toBe("OWNER");
    expect(await bcrypt.compare("senha-forte-1", owner.passwordHash)).toBe(true);
    expect(await db.select().from(tenantDomains).where(eq(tenantDomains.tenantId, tenantId))).toHaveLength(1);

    // Sem seed: nenhum produto, categoria ou zona de entrega.
    expect(await db.select().from(products).where(eq(products.tenantId, tenantId))).toHaveLength(0);
    expect(await db.select().from(categories).where(eq(categories.tenantId, tenantId))).toHaveLength(0);
    expect(await db.select().from(deliveryZones).where(eq(deliveryZones.tenantId, tenantId))).toHaveLength(0);
  });

  it("recusa slug e e-mail repetidos com mensagem clara, sem gravar nada", async () => {
    const { db } = await getTestDb();
    expect((await createTenantAtomic(input())).ok).toBe(true);
    const dupSlug = await createTenantAtomic(input({ ownerEmail: "outro@exemplo.com" }));
    expect(dupSlug).toMatchObject({ ok: false, field: "slug" });
    const dupEmail = await createTenantAtomic(input({ slug: "outra-loja", ownerEmail: "ZE@exemplo.com" }));
    expect(dupEmail).toMatchObject({ ok: false, field: "ownerEmail" });
    expect(await db.select().from(tenants)).toHaveLength(1);
  });

  it("conflito que surge no meio da gravação desfaz tudo (nada de meia loja)", async () => {
    const { db } = await getTestDb();
    // Entre a conferência e a gravação alguém cria a mesma loja: o hash da senha é o último passo antes do lote.
    const realHash = bcrypt.hash.bind(bcrypt);
    const spy = vi.spyOn(bcrypt, "hash").mockImplementationOnce(async (...args: Parameters<typeof bcrypt.hash>) => {
      await db.insert(tenants).values({ name: "Concorrente", slug: "burger-ze", openingHours: {} as never });
      return realHash(...args);
    });
    const result = await createTenantAtomic(input());
    spy.mockRestore();

    expect(result.ok).toBe(false);
    expect(await db.select().from(adminUsers)).toHaveLength(0);
    expect(await db.select().from(storeSettings)).toHaveLength(0);
    expect(await db.select().from(tenants)).toHaveLength(1); // só a do concorrente
  });
});

describe("updateTenantAsOperator e listagem", () => {
  const edit = (tenantId: string, over: Record<string, unknown> = {}) =>
    updateTenantSchema.parse({
      tenantId,
      name: "Burger do Zé",
      primaryColor: "#112233",
      loyaltyProgramName: "Milhas",
      loyaltyUnitLabel: "milhas",
      loyaltyMode: "BOTH",
      loyaltyIcon: "plane",
      ...over,
    });

  it("troca fidelidade, módulos, endereço e a senha do proprietário (derrubando as sessões)", async () => {
    const { db } = await getTestDb();
    const created = (await createTenantAtomic(input())) as { ok: true; data: { tenantId: string } };
    const tenantId = created.data.tenantId;

    const result = await updateTenantAsOperator(edit(tenantId, { moduleDineIn: true, moduleErpFinance: true, host: "novo.exemplo.com.br", newOwnerPassword: "nova-senha-9" }));
    expect(result.ok).toBe(true);

    const [tenant] = await db.select().from(tenants).where(eq(tenants.id, tenantId));
    expect(tenant).toMatchObject({ loyaltyProgramName: "Milhas", loyaltyMode: "BOTH", loyaltyIcon: "plane", primaryColor: "#112233" });
    const [settings] = await db.select().from(storeSettings).where(eq(storeSettings.tenantId, tenantId));
    expect(settings.modules).toEqual({ marketing: false, erpFinance: true });
    expect((settings.dineInSettings as { enabled: boolean }).enabled).toBe(true);
    const [owner] = await db.select().from(adminUsers).where(eq(adminUsers.tenantId, tenantId));
    expect(await bcrypt.compare("nova-senha-9", owner.passwordHash)).toBe(true);
    expect(owner.tokenVersion).toBe(1);

    const [row] = await listTenantsOverview();
    expect(row).toMatchObject({ slug: "burger-ze", host: "novo.exemplo.com.br", ownerEmail: "ze@exemplo.com" });
    expect(row.loyalty).toMatchObject({ name: "Milhas", mode: "BOTH", icon: "plane" });
    expect(row.modules).toEqual({ dineIn: true, marketing: false, erpFinance: true });
  });

  it("endereço de outra loja é recusado e nada muda", async () => {
    const { db } = await getTestDb();
    const a = (await createTenantAtomic(input({ host: "a.exemplo.com.br" }))) as { ok: true; data: { tenantId: string } };
    const b = (await createTenantAtomic(input({ slug: "loja-b", ownerEmail: "b@exemplo.com" }))) as { ok: true; data: { tenantId: string } };
    const result = await updateTenantAsOperator(edit(b.data.tenantId, { host: "a.exemplo.com.br", name: "Mudou" }));
    expect(result).toMatchObject({ ok: false, field: "host" });
    const [tenantB] = await db.select().from(tenants).where(eq(tenants.id, b.data.tenantId));
    expect(tenantB.name).not.toBe("Mudou");
    expect(await db.select().from(tenantDomains).where(eq(tenantDomains.tenantId, a.data.tenantId))).toHaveLength(1);
  });
});
