import { describe, expect, it } from "vitest";

import {
  decodeSuperAdminHash,
  encodeSuperAdminHash,
  findSuperAdminHash,
  formatSuperAdminUser,
  isSuperAdminEmail,
  parseSuperAdminEmails,
  parseSuperAdminUsers,
  superAdminConfigured,
  type SuperAdminEnv,
} from "./access";

/* Hashes bcrypt de mentira (só o formato importa aqui; a conferência da senha é testada em super-admin-password.test.ts). */
const HASH_A = "$2a$10$8IytLfpLpQsVRX/HA3dDX.Nj3YOCqR/q9Ah03t.QC3eP5LLP6Fe7i";
const HASH_B = "$2b$10$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ0123456".slice(0, 60);
const RAW = `${formatSuperAdminUser("Dono@Brasko.com.br", HASH_A)}, ${formatSuperAdminUser("ops@brasko.com.br", HASH_B)}`;

describe("codificação do hash", () => {
  it("vai e volta sem perder nada e não contém '$' (o dotenv expandiria)", () => {
    const encoded = encodeSuperAdminHash(HASH_A);
    expect(encoded).not.toContain("$");
    expect(decodeSuperAdminHash(encoded)).toBe(HASH_A);
  });
  it("recusa o que não é um hash bcrypt", () => {
    expect(decodeSuperAdminHash(encodeSuperAdminHash("senha-em-texto-puro"))).toBeNull();
    expect(decodeSuperAdminHash("!!!")).toBeNull();
    expect(decodeSuperAdminHash("")).toBeNull();
  });
});

describe("lista de operadores", () => {
  it("normaliza o e-mail e ignora entradas vazias ou malformadas", () => {
    expect(parseSuperAdminUsers(undefined)).toEqual([]);
    const raw = ` ${formatSuperAdminUser("A@x.com", HASH_A)} ,, sem-hash, b@x.com:naoebcrypt `;
    expect(parseSuperAdminUsers(raw)).toEqual([{ email: "a@x.com", hash: HASH_A }]);
    expect(parseSuperAdminEmails(raw)).toEqual(["a@x.com"]);
  });
  it("reconhece o e-mail sem diferenciar caixa", () => {
    expect(isSuperAdminEmail("DONO@brasko.com.br", RAW)).toBe(true);
    expect(isSuperAdminEmail("lojista@loja.com", RAW)).toBe(false);
    expect(isSuperAdminEmail("", RAW)).toBe(false);
  });
  it("cada operador tem o PRÓPRIO hash", () => {
    expect(findSuperAdminHash("dono@brasko.com.br", RAW)).toBe(HASH_A);
    expect(findSuperAdminHash("OPS@brasko.com.br", RAW)).toBe(HASH_B);
    expect(findSuperAdminHash("lojista@loja.com", RAW)).toBeNull();
  });
});

describe("configuração", () => {
  it("só liga com ao menos um operador válido", () => {
    expect(superAdminConfigured({ SUPER_ADMIN_USERS: RAW })).toBe(true);
    expect(superAdminConfigured({})).toBe(false);
    expect(superAdminConfigured({ SUPER_ADMIN_USERS: "ops@brasko.com.br:naoebcrypt" })).toBe(false);
  });
  it("o segredo único antigo e a lista antiga de e-mails não ligam mais a área", () => {
    const legacy = { SUPER_ADMIN_EMAILS: "ops@brasko.com.br", SUPER_ADMIN_SECRET: "segredo-bem-comprido-123" };
    expect(superAdminConfigured(legacy as unknown as SuperAdminEnv)).toBe(false);
  });
});
