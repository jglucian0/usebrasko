/**
 * Criação e edição de loja pelo operador com SQL real (PGlite): tudo numa transação, sem dados de exemplo, e
 * duplicidade (inclusive a que aparece no meio da gravação) não deixa meia loja para trás.
 */
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createTenantSchema, updateTenantSchema } from "@/core/super-admin/tenant-plan";
import { adminUsers, categories, customers, deliveryZones, orders, payments, products, storeSettings, tenantDomains, tenants } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { seedOrder, seedPayment, seedProduct } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());

import { createTenantAtomic, deleteTenantAsOperator, listTenantsOverview, updateTenantAsOperator } from "./tenants";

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

describe("cor de fundo da vitrine (tenants.theme.background)", () => {
  const edit = (tenantId: string, over: Record<string, unknown> = {}) =>
    updateTenantSchema.parse({ tenantId, name: "Burger do Zé", primaryColor: "#3B1F14", niche: "HAMBURGUERIA", loyaltyProgramName: "Pontos", loyaltyUnitLabel: "pontos", loyaltyMode: "CASHBACK", loyaltyIcon: "coins", ...over });

  it("grava só o fundo, preserva as outras cores do tema, não mexe quando ausente e remove quando vazio", async () => {
    const { db } = await getTestDb();
    const created = (await createTenantAtomic(input({ backgroundColor: "#FAF6F0" }))) as { ok: true; data: { tenantId: string } };
    const id = created.data.tenantId;
    const theme = async () => (await db.select().from(tenants).where(eq(tenants.id, id)))[0].theme as Record<string, unknown> | null;
    expect(await theme()).toEqual({ background: "#FAF6F0" });
    expect((await listTenantsOverview())[0].backgroundColor).toBe("#FAF6F0");

    await db.update(tenants).set({ theme: { accent: "#FFEDB4", dark: "#2C0E04", background: "#FAF6F0" } }).where(eq(tenants.id, id));
    expect((await updateTenantAsOperator(edit(id))).ok).toBe(true); // campo ausente: não mexe
    expect(await theme()).toEqual({ accent: "#FFEDB4", dark: "#2C0E04", background: "#FAF6F0" });
    expect((await updateTenantAsOperator(edit(id, { backgroundColor: "#F5EFE6" }))).ok).toBe(true);
    expect(await theme()).toEqual({ accent: "#FFEDB4", dark: "#2C0E04", background: "#F5EFE6" });
    expect((await updateTenantAsOperator(edit(id, { backgroundColor: "" }))).ok).toBe(true);
    expect(await theme()).toEqual({ accent: "#FFEDB4", dark: "#2C0E04" });
  });
});

describe("updateTenantAsOperator e listagem", () => {
  const edit = (tenantId: string, over: Record<string, unknown> = {}) =>
    updateTenantSchema.parse({
      tenantId,
      name: "Burger do Zé",
      primaryColor: "#112233",
      niche: "HAMBURGUERIA",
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

  it("o tipo de negócio é gravado na criação, aparece na lista e pode ser trocado depois", async () => {
    const { db } = await getTestDb();
    const created = (await createTenantAtomic(input({ niche: "PIZZARIA" }))) as { ok: true; data: { tenantId: string } };
    const tenantId = created.data.tenantId;
    expect((await db.select().from(tenants).where(eq(tenants.id, tenantId)))[0].niche).toBe("PIZZARIA");
    expect((await listTenantsOverview())[0].niche).toBe("PIZZARIA");

    expect((await updateTenantAsOperator(edit(tenantId, { niche: "CAFETERIA" }))).ok).toBe(true);
    expect((await db.select().from(tenants).where(eq(tenants.id, tenantId)))[0].niche).toBe("CAFETERIA");
    expect((await listTenantsOverview())[0].niche).toBe("CAFETERIA");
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

describe("deleteTenantAsOperator", () => {
  const create = async (slug: string, email: string) => ((await createTenantAtomic(input({ slug, ownerEmail: email, host: `${slug}.exemplo.com.br` }))) as { ok: true; data: { tenantId: string } }).data.tenantId;

  it("exclui a loja vazia e tudo o que é dela, sem tocar nas outras", async () => {
    const { db } = await getTestDb();
    const keep = await create("loja-fica", "fica@exemplo.com");
    const gone = await create("loja-sai", "sai@exemplo.com");

    const result = await deleteTenantAsOperator({ tenantId: gone, confirmSlug: "loja-sai", includeOrders: false, defaultSlug: "padrao" });
    expect(result).toEqual({ ok: true, data: { slug: "loja-sai" } });

    expect(await db.select().from(tenants).where(eq(tenants.id, gone))).toHaveLength(0);
    expect(await db.select().from(adminUsers).where(eq(adminUsers.tenantId, gone))).toHaveLength(0);
    expect(await db.select().from(storeSettings).where(eq(storeSettings.tenantId, gone))).toHaveLength(0);
    expect(await db.select().from(tenantDomains).where(eq(tenantDomains.tenantId, gone))).toHaveLength(0);
    // A outra loja segue intacta.
    expect(await db.select().from(tenants).where(eq(tenants.id, keep))).toHaveLength(1);
    expect(await db.select().from(adminUsers).where(eq(adminUsers.tenantId, keep))).toHaveLength(1);
    expect(await db.select().from(tenantDomains).where(eq(tenantDomains.tenantId, keep))).toHaveLength(1);
  });

  it("recusa a loja padrão, o slug errado e loja com pedidos sem a confirmação extra", async () => {
    const { db } = await getTestDb();
    const id = await create("loja-pedidos", "p@exemplo.com");
    const product = await seedProduct(db, id, "X-Burger");
    await seedOrder(db, id, { items: [{ productId: product, quantity: 1 }] });

    expect(await deleteTenantAsOperator({ tenantId: id, confirmSlug: "loja-pedidos", includeOrders: false, defaultSlug: "loja-pedidos" })).toMatchObject({ ok: false });
    expect(await deleteTenantAsOperator({ tenantId: id, confirmSlug: "errado", includeOrders: true, defaultSlug: "padrao" })).toMatchObject({ ok: false, field: "confirmSlug" });
    expect(await deleteTenantAsOperator({ tenantId: id, confirmSlug: "loja-pedidos", includeOrders: false, defaultSlug: "padrao" })).toMatchObject({ ok: false, field: "includeOrders" });
    expect(await db.select().from(tenants).where(eq(tenants.id, id))).toHaveLength(1);
  });

  it("com a confirmação extra apaga também cardápio, clientes, pedidos e pagamentos (a cascata do banco funciona)", async () => {
    const { db } = await getTestDb();
    const id = await create("loja-cheia", "cheia@exemplo.com");
    const product = await seedProduct(db, id, "X-Burger");
    const order = await seedOrder(db, id, { items: [{ productId: product, quantity: 2 }] });
    await seedPayment(db, order.id, 6000);

    const result = await deleteTenantAsOperator({ tenantId: id, confirmSlug: "loja-cheia", includeOrders: true, defaultSlug: "padrao" });
    expect(result.ok).toBe(true);
    for (const table of [products, categories, customers, orders]) {
      expect(await db.select().from(table).where(eq(table.tenantId, id))).toHaveLength(0);
    }
    expect(await db.select().from(payments).where(eq(payments.orderId, order.id))).toHaveLength(0);
    expect(await db.select().from(tenants).where(eq(tenants.id, id))).toHaveLength(0);
  });

  it("a listagem mostra os pedidos de cada loja e marca a loja padrão", async () => {
    const { db } = await getTestDb();
    const id = await create("loja-lista", "l@exemplo.com");
    const product = await seedProduct(db, id, "X");
    await seedOrder(db, id, { items: [{ productId: product, quantity: 1 }] });
    process.env.DEFAULT_TENANT_SLUG = "loja-lista";
    try {
      const [row] = await listTenantsOverview();
      expect(row).toMatchObject({ slug: "loja-lista", orderCount: 1, isPlatformDefault: true });
    } finally {
      delete process.env.DEFAULT_TENANT_SLUG;
    }
  });
});
