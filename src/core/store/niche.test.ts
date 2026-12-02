import { describe, expect, it } from "vitest";

import {
  favoriteFallback,
  heroPlaceholders,
  preparingStage,
  abandonedChatVariants,
  defaultCartCouponText,
  defaultCartText,
  defaultRatingText,
  defaultReopenText,
  NICHES,
  NICHE_LABELS,
  nicheVocab,
  reopenVariants,
  resolveNiche,
} from "./niche";

describe("nicho", () => {
  it("quatro nichos, com rótulo em português", () => {
    expect(NICHES).toEqual(["HAMBURGUERIA", "PIZZARIA", "RESTAURANTE", "CAFETERIA"]);
    expect(NICHE_LABELS).toEqual({ HAMBURGUERIA: "Hamburgueria", PIZZARIA: "Pizzaria", RESTAURANTE: "Restaurante", CAFETERIA: "Cafeteria" });
  });
  it("valor ausente ou inválido cai na hamburgueria (padrão histórico)", () => {
    expect(resolveNiche(null)).toBe("HAMBURGUERIA");
    expect(resolveNiche("lanchonete")).toBe("HAMBURGUERIA");
    expect(resolveNiche("PIZZARIA")).toBe("PIZZARIA");
  });
});

describe("textos padrão mudam com o nicho", () => {
  it("aviso de abertura: cada nicho fala do seu jeito, sempre com {loja} e {nome}", () => {
    expect(defaultReopenText("HAMBURGUERIA")).toContain("A chapa já está quente");
    expect(defaultReopenText("HAMBURGUERIA")).toContain("o lanche de hoje");
    expect(defaultReopenText("PIZZARIA")).toContain("O forno já está aceso");
    expect(defaultReopenText("PIZZARIA")).toContain("a pizza de hoje");
    expect(defaultReopenText("RESTAURANTE")).toContain("o prato de hoje");
    expect(defaultReopenText("CAFETERIA")).toContain("Já estamos prontos para atender");
    for (const n of NICHES) {
      expect(defaultReopenText(n)).toContain("{loja}");
      expect(defaultReopenText(n)).toContain("{nome}");
    }
  });

  it("pizzaria, restaurante e cafeteria não falam de chapa nem de lanche", () => {
    for (const n of ["PIZZARIA", "RESTAURANTE", "CAFETERIA"] as const) {
      const all = [
        defaultReopenText(n),
        defaultCartText(n),
        defaultCartCouponText(n),
        defaultRatingText(n),
        ...reopenVariants(n, { name: " Ana", attendant: "Malu", store: "Loja" }),
        ...abandonedChatVariants(n, " Ana"),
      ].join(" ");
      expect(all, n).not.toMatch(/chapa|lanche|🍔/i);
    }
  });

  it("emoji do nicho no carrinho e na avaliação", () => {
    expect(defaultCartText("PIZZARIA")).toContain("🍕");
    expect(defaultCartText("CAFETERIA")).toContain("☕");
    expect(defaultRatingText("RESTAURANTE")).toContain("🍽️");
    expect(defaultCartCouponText("HAMBURGUERIA")).toContain("🍔");
    expect(defaultCartCouponText("HAMBURGUERIA")).toContain("{cupom}");
  });

  it("variações do aviso de abertura e do convite usam o vocabulário do nicho", () => {
    const pizza = reopenVariants("PIZZARIA", { name: " Ana", attendant: "Malu", store: "Pizza do Zé" });
    expect(pizza).toHaveLength(3);
    expect(pizza.join(" ")).toContain("o forno já está aceso");
    expect(pizza.join(" ")).toContain("Pizza do Zé");
    expect(abandonedChatVariants("CAFETERIA", "")).toHaveLength(3);
  });

  it("vocabulário nunca vem vazio", () => {
    for (const n of NICHES) expect(Object.values(nicheVocab(n)).every(Boolean)).toBe(true);
  });
});

describe("preparingStage (nome da etapa em preparo)", () => {
  it("hamburgueria mantém Na Chapa; pizzaria No Forno; restaurante e cafeteria um nome genérico", () => {
    expect(preparingStage("HAMBURGUERIA").title).toBe("Na Chapa");
    expect(preparingStage(undefined).title).toBe("Na Chapa");
    expect(preparingStage("PIZZARIA").title).toBe("No Forno");
    expect(preparingStage("RESTAURANTE").title).toBe("Em Preparo");
    expect(preparingStage("CAFETERIA")).toEqual({ title: "Em Preparo", empty: "Nada em preparo agora" });
  });
});

describe("heroPlaceholders", () => {
  it("cada nicho tem exemplos próprios e só a cafeteria fala de café", () => {
    const h = heroPlaceholders("HAMBURGUERIA");
    expect(h.badge).toContain("Hamburgueria");
    expect(`${h.badge} ${h.title} ${h.subtitle}`).not.toMatch(/caf[eé]/i);
    expect(heroPlaceholders("PIZZARIA").title).toMatch(/pizza/i);
    expect(heroPlaceholders("CAFETERIA").badge).toContain("Cafeteria");
  });
  it("nulo ou lixo cai na hamburgueria", () => {
    expect(heroPlaceholders(null)).toEqual(heroPlaceholders("HAMBURGUERIA"));
    expect(heroPlaceholders("X")).toEqual(heroPlaceholders("HAMBURGUERIA"));
  });
});

describe("favoriteFallback", () => {
  it("o item genérico acompanha o nicho; desconhecido cai em burger", () => {
    expect(favoriteFallback("PIZZARIA")).toBe("pizza");
    expect(favoriteFallback("RESTAURANTE")).toBe("prato");
    expect(favoriteFallback("CAFETERIA")).toBe("café");
    expect(favoriteFallback(null)).toBe("burger");
  });
});
