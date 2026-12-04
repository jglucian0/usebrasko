import { describe, expect, it } from "vitest";

import { buildLeadEmail, leadSchema, normalizeSalesWhatsApp, whatsAppUrl } from "./lead";

const valid = { name: " Ana  Lima ", business: "Lanches da Ana", whatsapp: "(11) 98888-7777", segment: "Pizzaria" };

describe("pedido de implantação", () => {
  it("normaliza e valida", () => {
    expect(leadSchema.parse(valid)).toEqual({ name: "Ana Lima", business: "Lanches da Ana", whatsapp: "11988887777", segment: "Pizzaria" });
    for (const over of [{ whatsapp: "123" }, { segment: "Outra coisa" }, { name: " " }, { business: "" }]) {
      expect(leadSchema.safeParse({ ...valid, ...over }).success).toBe(false);
    }
  });
  it("sistema atual é opcional, validado e vai no e-mail", () => {
    expect(leadSchema.parse({ ...valid, currentSystem: "" }).currentSystem).toBeUndefined();
    expect(leadSchema.safeParse({ ...valid, currentSystem: "<script>" }).success).toBe(false);
    expect(buildLeadEmail(leadSchema.parse({ ...valid, currentSystem: "Goomer" })).text).toContain("Sistema atual: Goomer");
    expect(buildLeadEmail(leadSchema.parse(valid)).text).not.toContain("Sistema atual");
  });
  it("número comercial: com ou sem DDI; vazio = desligado", () => {
    expect(normalizeSalesWhatsApp("(11) 98888-7777")).toBe("5511988887777");
    expect(normalizeSalesWhatsApp("+55 11 98888-7777")).toBe("5511988887777");
    expect(normalizeSalesWhatsApp("")).toBeNull();
    expect(normalizeSalesWhatsApp(undefined)).toBeNull();
    expect(whatsAppUrl("5511988887777", "Olá & tchau")).toBe("https://wa.me/5511988887777?text=Ol%C3%A1%20%26%20tchau");
  });
  it("o e-mail escapa HTML", () => {
    expect(buildLeadEmail(leadSchema.parse({ ...valid, business: "<b>x</b>" })).html).not.toContain("<b>");
  });
});
