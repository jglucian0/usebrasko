import { describe, expect, it } from "vitest";

import { agreeStoreVariable, storeGender, storePhrases } from "./store-article";

describe("storeGender", () => {
  it.each(["Divino Burguer", "Burger do Zé", "Restaurante Sabor", "Divino Burguer Delivery", "Café Central", "Passaporte Burguer"])("%s é masculino", (name) => {
    expect(storeGender(name)).toBe("M");
  });

  it.each(["Pizzaria do João", "Divina Pizza", "Hamburgueria Artesanal do Bairro", "Cantina Bella", "Padaria Sol", "Loja Teste"])("%s é feminino", (name) => {
    expect(storeGender(name)).toBe("F");
  });

  it("sem palavra conhecida, ou com artigo no começo: não adivinha", () => {
    expect(storeGender("Sabores & Cia")).toBeNull();
    expect(storeGender("O Rei do Burguer")).toBeNull();
  });
});

describe("storePhrases", () => {
  it("masculino, feminino, neutro e sem nome", () => {
    expect(storePhrases("Divino Burguer")).toEqual({ of: "do Divino Burguer", at: "no Divino Burguer" });
    expect(storePhrases("Pizzaria Sol")).toEqual({ of: "da Pizzaria Sol", at: "na Pizzaria Sol" });
    expect(storePhrases("Sabores")).toEqual({ of: "de Sabores", at: "em Sabores" });
    expect(storePhrases(null)).toEqual({ of: "da loja", at: "na loja" });
  });

  it("a frase do dono vence; sem do/da/de é ignorada nos avisos", () => {
    expect(storePhrases("Sabores", " da  Sabores ")).toEqual({ of: "da Sabores", at: "na Sabores" });
    expect(storePhrases("Divino Burguer", "pela Divino").of).toBe("do Divino Burguer");
  });
});

describe("agreeStoreVariable", () => {
  it("acerta a preposição antes de {loja}", () => {
    expect(agreeStoreVariable("Aqui na {loja}! Na {loja} e da {loja}", "Divino Burguer")).toBe("Aqui no {loja}! No {loja} e do {loja}");
    expect(agreeStoreVariable("Aqui no {loja}", "Pizzaria Sol")).toBe("Aqui na {loja}");
  });

  it("não mexe quando não sabe o gênero nem dentro de outra palavra", () => {
    expect(agreeStoreVariable("Aqui na {loja}", "Sabores")).toBe("Aqui na {loja}");
    expect(agreeStoreVariable("Aqui na {loja}", null)).toBe("Aqui na {loja}");
    expect(agreeStoreVariable("pizzana {loja}", "Divino Burguer")).toBe("pizzana {loja}");
  });
});
