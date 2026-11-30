import { describe, expect, it } from "vitest";

import { checkSuperAdminLogin, isSuperAdminEmail, parseSuperAdminEmails, safeEqualText, superAdminConfigured } from "./access";

const env = { SUPER_ADMIN_EMAILS: "Dono@Brasko.com.br, ops@brasko.com.br", SUPER_ADMIN_SECRET: "segredo-bem-comprido-123" };

describe("lista de operadores", () => {
  it("normaliza e ignora vazios", () => {
    expect(parseSuperAdminEmails(" A@x.com ,, b@x.com ")).toEqual(["a@x.com", "b@x.com"]);
    expect(parseSuperAdminEmails(undefined)).toEqual([]);
  });
  it("reconhece o e-mail sem diferenciar caixa", () => {
    expect(isSuperAdminEmail("DONO@brasko.com.br", env.SUPER_ADMIN_EMAILS)).toBe(true);
    expect(isSuperAdminEmail("lojista@loja.com", env.SUPER_ADMIN_EMAILS)).toBe(false);
    expect(isSuperAdminEmail("", env.SUPER_ADMIN_EMAILS)).toBe(false);
  });
});

describe("checkSuperAdminLogin", () => {
  it("aceita e-mail da lista com o segredo certo", () => {
    expect(checkSuperAdminLogin({ email: "ops@brasko.com.br", password: env.SUPER_ADMIN_SECRET }, env)).toBe(true);
  });
  it("bloqueia lojista comum, mesmo com o segredo", () => {
    expect(checkSuperAdminLogin({ email: "lojista@loja.com", password: env.SUPER_ADMIN_SECRET }, env)).toBe(false);
  });
  it("bloqueia segredo errado", () => {
    expect(checkSuperAdminLogin({ email: "ops@brasko.com.br", password: "errado" }, env)).toBe(false);
  });
  it("sem configuração (ou segredo curto) nega tudo", () => {
    expect(checkSuperAdminLogin({ email: "ops@brasko.com.br", password: "" }, {})).toBe(false);
    const weak = { SUPER_ADMIN_EMAILS: "ops@brasko.com.br", SUPER_ADMIN_SECRET: "curto" };
    expect(superAdminConfigured(weak)).toBe(false);
    expect(checkSuperAdminLogin({ email: "ops@brasko.com.br", password: "curto" }, weak)).toBe(false);
  });
});

describe("safeEqualText", () => {
  it("compara por inteiro", () => {
    expect(safeEqualText("abc", "abc")).toBe(true);
    expect(safeEqualText("abc", "abd")).toBe(false);
    expect(safeEqualText("abc", "abcd")).toBe(false);
  });
});
