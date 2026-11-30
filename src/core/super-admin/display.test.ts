import { describe, expect, it } from "vitest";

import { activeModuleNames, loyaltySummary, tenantAddress } from "./display";

describe("exibição da lista de lojas", () => {
  it("endereço: domínio próprio, subdomínio da plataforma ou só o slug", () => {
    expect(tenantAddress({ slug: "ze", host: "ze.com.br", baseDomain: "brasko.app" })).toBe("ze.com.br");
    expect(tenantAddress({ slug: "ze", host: null, baseDomain: "brasko.app" })).toBe("ze.brasko.app");
    expect(tenantAddress({ slug: "ze", host: null, baseDomain: null })).toBe("ze");
  });
  it("módulos ativos em ordem fixa; nenhum = lista vazia", () => {
    expect(activeModuleNames({ dineIn: true, marketing: false, erpFinance: true })).toEqual(["Salão", "Gestão"]);
    expect(activeModuleNames({ dineIn: false, marketing: false, erpFinance: false })).toEqual([]);
  });
  it("resumo da fidelidade", () => {
    expect(loyaltySummary({ name: "Milhas", unitLabel: "milhas", mode: "BOTH", icon: "plane" })).toBe("Milhas · Pontos + Cashback");
  });
});
