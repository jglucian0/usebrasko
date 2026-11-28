/** E-mail do painel único no sistema todo, com SQL real (PGlite): login sem perguntar a loja. */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { adminUsers } from "@/infra/db/schema";
import { isUniqueViolation } from "@/infra/db/errors";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());

import { findAdminByEmail, isAdminEmailTaken } from "./admin-lookup";

let lojaA: string;
let lojaB: string;

beforeEach(async () => {
  await resetTestDb();
  const { db } = await getTestDb();
  lojaA = await seedTenant(db);
  lojaB = await seedTenant(db);
  await db.insert(adminUsers).values({ tenantId: lojaA, name: "Dona A", email: "Dona.A@Exemplo.com", passwordHash: "x", role: "OWNER" });
});

describe("findAdminByEmail", () => {
  it("acha o usuário e a loja dele só pelo e-mail, sem diferença de caixa", async () => {
    const user = await findAdminByEmail("dona.a@exemplo.com");
    expect(user?.tenantId).toBe(lojaA);
    expect((await findAdminByEmail("  DONA.A@EXEMPLO.COM "))?.tenantId).toBe(lojaA);
  });

  it("e-mail desconhecido não acha ninguém", async () => {
    expect(await findAdminByEmail("ninguem@exemplo.com")).toBeNull();
  });
});

describe("isAdminEmailTaken", () => {
  it("vale para qualquer loja", async () => {
    expect(await isAdminEmailTaken("dona.a@exemplo.com")).toBe(true);
    expect(await isAdminEmailTaken("livre@exemplo.com")).toBe(false);
  });
});

describe("índice único global", () => {
  it("o mesmo e-mail não entra em outra loja, nem com outra caixa", async () => {
    const { db } = await getTestDb();
    const attempt = db.insert(adminUsers).values({ tenantId: lojaB, name: "Outro", email: "DONA.a@exemplo.com", passwordHash: "x", role: "OWNER" });
    await expect(attempt).rejects.toSatisfy(isUniqueViolation);
  });

  it("e-mails diferentes convivem em lojas diferentes", async () => {
    const { db } = await getTestDb();
    await db.insert(adminUsers).values({ tenantId: lojaB, name: "Dono B", email: "dono.b@exemplo.com", passwordHash: "x", role: "OWNER" });
    expect((await findAdminByEmail("dono.b@exemplo.com"))?.tenantId).toBe(lojaB);
  });
});
