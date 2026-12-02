import { describe, expect, it } from "vitest";

import { renderTemplateExample, templateButtonUrl, templateParams, templateSpec, TEMPLATE_SPECS, validateTemplateSpec } from "./templates";

describe("catálogo de modelos", () => {
  it("todos cumprem as regras da Meta e têm nome e variável de ambiente únicos", () => {
    for (const spec of TEMPLATE_SPECS) expect(validateTemplateSpec(spec), spec.key).toEqual([]);
    expect(new Set(TEMPLATE_SPECS.map((t) => t.suggestedName)).size).toBe(TEMPLATE_SPECS.length);
    expect(new Set(TEMPLATE_SPECS.map((t) => t.envVar)).size).toBe(TEMPLATE_SPECS.length);
    for (const spec of TEMPLATE_SPECS) expect(spec.suggestedName).toMatch(/^[a-z0-9_]+$/);
  });

  it("nenhum texto cita a Passaporte: o nome da loja é variável", () => {
    for (const spec of TEMPLATE_SPECS) expect(spec.body, spec.key).not.toMatch(/passaporte|✈/i);
    for (const spec of TEMPLATE_SPECS.filter((t) => t.vars.some((v) => v.key === "loja"))) expect(spec.body).toMatch(/\{\{\d\}\}/);
  });

  it("a ordem das variáveis é a do texto (o modelo de convite ao 2º pedido leva a loja em {{3}})", () => {
    expect(templateSpec("SECOND_ORDER").vars.map((v) => v.key)).toEqual(["nome", "atendente", "loja", "lanche", "desconto", "validade"]);
    expect(templateSpec("WINBACK").vars.map((v) => v.key)).toEqual(["nome", "loja", "lanche", "desconto", "validade"]);
    expect(templateSpec("REOPEN").vars.map((v) => v.key)).toEqual(["nome", "atendente", "loja"]);
    expect(templateSpec("CART").vars.map((v) => v.key)).toEqual(["nome", "atendente", "loja", "itens"]);
    expect(templateSpec("MILES_EXPIRY").vars.map((v) => v.key)).toEqual(["nome", "loja", "saldo", "data"]);
  });
});

describe("templateParams", () => {
  it("monta na ordem do modelo", () => {
    expect(templateParams("REOPEN", { loja: "de Divino Burguer", nome: "Ana", atendente: "Malu" })).toEqual(["Ana", "Malu", "de Divino Burguer"]);
  });
  it("valor faltando é erro (a Meta recusa parâmetro vazio)", () => {
    expect(() => templateParams("REOPEN", { nome: "Ana", atendente: "Malu" })).toThrow(/loja/);
    expect(() => templateParams("REOPEN", { nome: " ", atendente: "Malu", loja: "x" })).toThrow(/nome/);
  });
});

describe("renderTemplateExample e botão", () => {
  it("troca as variáveis pelos exemplos ou pelos valores dados", () => {
    expect(renderTemplateExample(templateSpec("REOPEN"))).toBe("Oi, João! Aqui é a Malu, atendente do Passaporte Burguer. Já abrimos e estamos prontos para receber o seu pedido. Quer ver o cardápio?");
    expect(renderTemplateExample(templateSpec("REOPEN"), { loja: "de Divino Pizza" })).toContain("atendente de Divino Pizza");
  });
  it("o endereço do botão é o da loja; sem botão ou sem endereço, nulo", () => {
    expect(templateButtonUrl(templateSpec("CART"), "https://divino.usebrasko.com.br/")).toBe("https://divino.usebrasko.com.br/carrinho/{{1}}");
    expect(templateButtonUrl(templateSpec("CART"), null)).toBeNull();
    expect(templateButtonUrl(templateSpec("REOPEN"), "https://x.com")).toBeNull();
  });
});

describe("validateTemplateSpec", () => {
  const base = templateSpec("REOPEN");
  it("pega variável no começo, no fim, colada ou fora de ordem", () => {
    expect(validateTemplateSpec({ ...base, body: "{{1}} oi {{2}} e {{3}}" }).join(" ")).toMatch(/começar/);
    expect(validateTemplateSpec({ ...base, body: "Oi {{1}} {{2}} e {{3}}." }).join(" ")).toMatch(/coladas/);
    expect(validateTemplateSpec({ ...base, body: "Oi {{2}}, {{1}} e {{3}}." }).join(" ")).toMatch(/sequência/);
    expect(validateTemplateSpec({ ...base, body: "Oi {{1}} e {{2}}." }).join(" ")).toMatch(/quantidade/);
  });
});
