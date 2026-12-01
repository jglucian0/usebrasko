import bcrypt from "bcryptjs";
import { describe, expect, it } from "vitest";

import { formatSuperAdminUser } from "@/core/super-admin/access";

import { verifySuperAdminPassword } from "./super-admin-password";

/* Custo baixo só para o teste ficar rápido. */
const hash = (password: string) => bcrypt.hashSync(password, 4);

const RAW = [
  formatSuperAdminUser("dono@brasko.com.br", hash("senha-do-dono-123")),
  formatSuperAdminUser("ops@brasko.com.br", hash("senha-do-ops-456")),
].join(",");

describe("verifySuperAdminPassword", () => {
  it("cada operador entra com a PRÓPRIA senha", async () => {
    expect(await verifySuperAdminPassword("dono@brasko.com.br", "senha-do-dono-123", RAW)).toBe(true);
    expect(await verifySuperAdminPassword("OPS@brasko.com.br", "senha-do-ops-456", RAW)).toBe(true);
  });

  it("a senha de um operador NÃO abre a conta de outro", async () => {
    expect(await verifySuperAdminPassword("dono@brasko.com.br", "senha-do-ops-456", RAW)).toBe(false);
    expect(await verifySuperAdminPassword("ops@brasko.com.br", "senha-do-dono-123", RAW)).toBe(false);
  });

  it("e-mail fora da lista, senha vazia ou errada são recusados", async () => {
    expect(await verifySuperAdminPassword("lojista@loja.com", "senha-do-dono-123", RAW)).toBe(false);
    expect(await verifySuperAdminPassword("dono@brasko.com.br", "", RAW)).toBe(false);
    expect(await verifySuperAdminPassword("dono@brasko.com.br", "errada", RAW)).toBe(false);
  });

  it("sem configuração nega tudo", async () => {
    expect(await verifySuperAdminPassword("dono@brasko.com.br", "senha-do-dono-123", undefined)).toBe(false);
    expect(await verifySuperAdminPassword("dono@brasko.com.br", "senha-do-dono-123", "")).toBe(false);
  });
});
