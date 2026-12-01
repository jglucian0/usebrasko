import { describe, expect, it } from "vitest";

import { createTenantSchema, customerPortalFromInput } from "@/core/super-admin/tenant-plan";

import { readableOn, resolveCustomerPortal, safePrimaryColor } from "./portal";

describe("resolveCustomerPortal", () => {
  it("padrão é STANDARD sem carimbos", () => {
    expect(resolveCustomerPortal(null)).toEqual({ theme: "STANDARD", enableStampsCollection: false });
    expect(resolveCustomerPortal({ theme: "lixo", enableStampsCollection: true })).toEqual({ theme: "STANDARD", enableStampsCollection: false });
  });

  it("carimbos só valem no tema de viagem", () => {
    expect(resolveCustomerPortal({ theme: "PASSPORT_TRAVEL", enableStampsCollection: true })).toEqual({ theme: "PASSPORT_TRAVEL", enableStampsCollection: true });
    expect(resolveCustomerPortal({ theme: "STANDARD", enableStampsCollection: true }).enableStampsCollection).toBe(false);
  });
});

describe("cores", () => {
  it("cor inválida cai no laranja neutro e o texto contrasta", () => {
    expect(safePrimaryColor("vermelho")).toBe("#FF5A1F");
    expect(readableOn("#FFFFFF")).toBe("#111827");
    expect(readableOn("#000000")).toBe("#FFFFFF");
  });
});

describe("governança no super-admin", () => {
  const base = {
    name: "Loja",
    slug: "loja-nova",
    loyaltyProgramName: "Pontos",
    loyaltyUnitLabel: "pontos",
    loyaltyMode: "CASHBACK",
    loyaltyIcon: "coins",
    ownerName: "Dono",
    ownerEmail: "dono@exemplo.com",
    ownerPassword: "senha-segura-1",
  };

  it("loja nova nasce STANDARD e sem coleção de carimbos", () => {
    const parsed = createTenantSchema.parse(base);
    expect(parsed.customerPortalTheme).toBe("STANDARD");
    expect(parsed.enableStampsCollection).toBe(false);
  });

  it("recusa tema desconhecido", () => {
    expect(createTenantSchema.safeParse({ ...base, customerPortalTheme: "OUTRO" }).success).toBe(false);
  });

  it("carimbos ligados fora do tema de viagem são descartados", () => {
    expect(customerPortalFromInput({ customerPortalTheme: "STANDARD", enableStampsCollection: true })).toEqual({ customerPortalTheme: "STANDARD", enableStampsCollection: false });
    expect(customerPortalFromInput({ customerPortalTheme: "PASSPORT_TRAVEL", enableStampsCollection: true })).toEqual({ customerPortalTheme: "PASSPORT_TRAVEL", enableStampsCollection: true });
  });
});
