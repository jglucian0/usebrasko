import { describe, expect, it } from "vitest";

import { DEFAULT_LOYALTY, loyaltyModeLabel, loyaltyProgramSchema, resolveLoyalty } from "./program";

describe("resolveLoyalty", () => {
  it("sem dados usa o padrão (Pontos / cashback / moedas)", () => {
    expect(resolveLoyalty(null)).toEqual(DEFAULT_LOYALTY);
    expect(resolveLoyalty({})).toEqual(DEFAULT_LOYALTY);
  });
  it("mantém a configuração válida", () => {
    expect(resolveLoyalty({ name: "Milhas", unitLabel: "milhas", mode: "BOTH", icon: "plane" })).toEqual({
      name: "Milhas",
      unitLabel: "milhas",
      mode: "BOTH",
      icon: "plane",
    });
  });
  it("modo e ícone inválidos voltam ao padrão; avião fora do tema viagem vira moedas", () => {
    expect(resolveLoyalty({ name: "Pontos", mode: "XX", icon: "rocket" })).toMatchObject({ mode: "CASHBACK", icon: "coins" });
    expect(resolveLoyalty({ name: "Pontos", icon: "plane" }).icon).toBe("coins");
  });
});

describe("loyaltyProgramSchema", () => {
  it("aceita avião só no tema viagem", () => {
    expect(loyaltyProgramSchema.safeParse({ name: "Milhas", unitLabel: "milhas", mode: "POINTS", icon: "plane" }).success).toBe(true);
    expect(loyaltyProgramSchema.safeParse({ name: "Pontos", unitLabel: "pontos", mode: "POINTS", icon: "plane" }).success).toBe(false);
  });
  it("recusa nome vazio ou longo demais", () => {
    expect(loyaltyProgramSchema.safeParse({ name: " ", unitLabel: "x", mode: "POINTS", icon: "star" }).success).toBe(false);
    expect(loyaltyProgramSchema.safeParse({ name: "a".repeat(25), unitLabel: "x", mode: "POINTS", icon: "star" }).success).toBe(false);
  });
});

describe("loyaltyModeLabel", () => {
  it("rotula a mecânica", () => {
    expect(loyaltyModeLabel("POINTS")).toBe("Pontos");
    expect(loyaltyModeLabel("CASHBACK")).toBe("Cashback");
    expect(loyaltyModeLabel("BOTH")).toBe("Pontos + Cashback");
  });
});
