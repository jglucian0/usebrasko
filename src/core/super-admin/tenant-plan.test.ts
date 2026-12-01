import { describe, expect, it } from "vitest";

import { buildTenantCreationPlan, createTenantSchema, updateTenantSchema } from "./tenant-plan";

const base = {
  name: "Burger do Zé",
  slug: "burger-ze",
  loyaltyProgramName: "Pontos",
  loyaltyUnitLabel: "pontos",
  loyaltyMode: "CASHBACK",
  loyaltyIcon: "coins",
  ownerName: "Zé",
  ownerEmail: "Ze@Exemplo.com",
  ownerPassword: "senha-forte-1",
};

describe("createTenantSchema", () => {
  it("aplica os padrões: cor Brasa, assistente Malu e todos os módulos desligados", () => {
    const v = createTenantSchema.parse(base);
    expect(v.primaryColor).toBe("#FF5A1F");
    expect(v.assistantName).toBe("Malu");
    expect([v.moduleDineIn, v.moduleMarketing, v.moduleErpFinance]).toEqual([false, false, false]);
    expect(v.ownerEmail).toBe("ze@exemplo.com");
  });
  it("recusa slug reservado/inválido, senha curta e e-mail ruim", () => {
    expect(createTenantSchema.safeParse({ ...base, slug: "admin" }).success).toBe(false);
    expect(createTenantSchema.safeParse({ ...base, slug: "A B" }).success).toBe(false);
    expect(createTenantSchema.safeParse({ ...base, ownerPassword: "123" }).success).toBe(false);
    expect(createTenantSchema.safeParse({ ...base, ownerEmail: "x" }).success).toBe(false);
  });
  it("normaliza o domínio e recusa endereço sem ponto", () => {
    expect(createTenantSchema.parse({ ...base, host: "https://Loja.Exemplo.com.br/" }).host).toBe("loja.exemplo.com.br");
    expect(createTenantSchema.safeParse({ ...base, host: "semponto" }).success).toBe(false);
  });
  it("tipo de negócio: padrão hamburgueria, aceita os quatro nichos e recusa outro", () => {
    expect(createTenantSchema.parse(base).niche).toBe("HAMBURGUERIA");
    for (const niche of ["HAMBURGUERIA", "PIZZARIA", "RESTAURANTE", "CAFETERIA"]) expect(createTenantSchema.parse({ ...base, niche }).niche).toBe(niche);
    expect(createTenantSchema.safeParse({ ...base, niche: "LANCHONETE" }).success).toBe(false);
  });
  it("avião só no tema viagem", () => {
    expect(createTenantSchema.safeParse({ ...base, loyaltyIcon: "plane" }).success).toBe(false);
    expect(createTenantSchema.safeParse({ ...base, loyaltyProgramName: "Milhas", loyaltyUnitLabel: "milhas", loyaltyIcon: "plane" }).success).toBe(true);
  });
});

describe("buildTenantCreationPlan", () => {
  const input = createTenantSchema.parse({ ...base, assistantName: "Bia", moduleMarketing: true, host: "loja.exemplo.com.br" });
  const plan = buildTenantCreationPlan(input, { tenantId: "t1", passwordHash: "hash" });

  it("cria só tenant, dono, configurações e domínio (nada de produto, categoria ou zona de exemplo)", () => {
    expect(Object.keys(plan).sort()).toEqual(["domain", "owner", "settings", "tenant"]);
    expect(plan.tenant).toMatchObject({ id: "t1", slug: "burger-ze", whiteLabel: false, loyaltyProgramName: "Pontos", loyaltyMode: "CASHBACK" });
    expect(plan.owner).toMatchObject({ tenantId: "t1", role: "OWNER", email: "ze@exemplo.com", passwordHash: "hash" });
    expect(plan.domain).toMatchObject({ tenantId: "t1", host: "loja.exemplo.com.br", isPrimary: true });
  });
  it("grava o tipo de negócio da loja", () => {
    const pizza = buildTenantCreationPlan(createTenantSchema.parse({ ...base, niche: "PIZZARIA" }), { tenantId: "t3", passwordHash: "h" });
    expect(pizza.tenant.niche).toBe("PIZZARIA");
    expect(plan.tenant.niche).toBe("HAMBURGUERIA");
  });
  it("guarda os módulos iniciais e o nome da assistente", () => {
    expect(plan.settings.modules).toEqual({ marketing: true, erpFinance: false });
    expect(plan.settings.dineInSettings.enabled).toBe(false);
    expect(plan.settings.assistant.name).toBe("Bia");
    expect(plan.settings.botMessages.attendantName).toBe("Bia");
  });
  it("sem domínio informado não cria endereço", () => {
    expect(buildTenantCreationPlan(createTenantSchema.parse(base), { tenantId: "t2", passwordHash: "h" }).domain).toBeNull();
  });
});

describe("updateTenantSchema", () => {
  const edit = { tenantId: "11111111-1111-4111-8111-111111111111", name: "Loja", primaryColor: "#112233", niche: "CAFETERIA", loyaltyProgramName: "Milhas", loyaltyUnitLabel: "milhas", loyaltyMode: "BOTH", loyaltyIcon: "plane" };
  it("senha em branco não troca a senha; senha curta é recusada", () => {
    expect(updateTenantSchema.parse({ ...edit, newOwnerPassword: "" }).newOwnerPassword).toBeUndefined();
    expect(updateTenantSchema.safeParse({ ...edit, newOwnerPassword: "123" }).success).toBe(false);
    expect(updateTenantSchema.parse({ ...edit, newOwnerPassword: "nova-senha-1" }).newOwnerPassword).toBe("nova-senha-1");
  });
});
