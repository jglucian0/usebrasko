import { describe, expect, it } from "vitest";

import { cleanEnvValue, courierPushPayload, vapidProblem } from "./push-message";

describe("courierPushPayload", () => {
  it("uma entrega: título com o número e bairro no corpo", () => {
    const p = courierPushPayload({ orderNumber: 123, neighborhood: "Zona 07" });
    expect(p.title).toBe("Nova entrega #123");
    expect(p.body).toContain("Zona 07");
    expect(p.url).toBe("/entregador");
    expect(p.tag).toBe("delivery-123");
  });
  it("sem bairro não deixa buraco no texto", () => {
    const p = courierPushPayload({ orderNumber: 7, neighborhood: null });
    expect(p.body).not.toMatch(/null|undefined/);
  });
  it("atribuída pelo painel diz que é para ele", () => {
    const p = courierPushPayload({ orderNumber: 9, neighborhood: null, assigned: true });
    expect(p.title).toBe("Entrega #9 para você");
  });
});

const PUB = "B".repeat(87);
const PRIV = "c".repeat(43);

describe("vapidProblem", () => {
  it("aceita chaves no formato certo", () => {
    expect(vapidProblem({ publicKey: PUB, privateKey: PRIV, subject: "mailto:a@b.com" })).toBeNull();
    expect(vapidProblem({ publicKey: PUB, privateKey: PRIV, subject: "https://site.com.br" })).toBeNull();
  });
  it("aponta chave ausente, tamanho errado e subject inválido", () => {
    expect(vapidProblem({ publicKey: PUB, privateKey: undefined, subject: "mailto:a@b.com" })).toMatch(/Faltam/);
    expect(vapidProblem({ publicKey: PUB.slice(1), privateKey: PRIV, subject: "mailto:a@b.com" })).toMatch(/PUBLIC_KEY inválida/);
    expect(vapidProblem({ publicKey: PUB, privateKey: PRIV + "=", subject: "mailto:a@b.com" })).toMatch(/PRIVATE_KEY inválida/);
    expect(vapidProblem({ publicKey: PUB, privateKey: PRIV, subject: "contato@site.com" })).toMatch(/SUBJECT/);
    expect(vapidProblem({ publicKey: PUB, privateKey: PRIV, subject: "" })).toMatch(/SUBJECT/);
  });
});

describe("cleanEnvValue", () => {
  it("tira espaços e aspas coladas no segredo", () => {
    expect(cleanEnvValue('  "abc" ')).toBe("abc");
    expect(cleanEnvValue("abc\n")).toBe("abc");
    expect(cleanEnvValue("'abc'")).toBe("abc");
    expect(cleanEnvValue("   ")).toBeUndefined();
    expect(cleanEnvValue(undefined)).toBeUndefined();
  });
});
