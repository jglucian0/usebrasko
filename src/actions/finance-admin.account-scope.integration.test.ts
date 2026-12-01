/**
 * Integração (SQL real): o dono de uma loja NUNCA altera nem apaga conta do plano de outra loja, mesmo sabendo o id.
 * (O SELECT de posse já barra; o filtro de loja no UPDATE/DELETE é a segunda trava, caso o SELECT mude um dia.)
 */
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { chartOfAccounts } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { accountId, seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());

const state = vi.hoisted(() => ({ session: null as null | { userId: string; tenantId: string; name: string; role: "OWNER" | "KITCHEN" } }));
vi.mock("@/infra/auth/active-session", () => ({ getActiveAdminSession: async () => state.session }));

import { deleteAccount, updateAccount } from "./finance-admin";

let tenantA: string;
let tenantB: string;
let accountOfB: string;

beforeEach(async () => {
  await resetTestDb();
  const { db } = await getTestDb();
  tenantA = await seedTenant(db);
  tenantB = await seedTenant(db);
  accountOfB = await accountId(db, tenantB, "5.01");
  await accountId(db, tenantA, "5.01");
  state.session = { userId: "22222222-2222-4222-8222-222222222222", tenantId: tenantA, name: "Dono A", role: "OWNER" };
});

async function rowOfB() {
  const { db } = await getTestDb();
  const [row] = await db
    .select({ name: chartOfAccounts.name, active: chartOfAccounts.active })
    .from(chartOfAccounts)
    .where(and(eq(chartOfAccounts.id, accountOfB), eq(chartOfAccounts.tenantId, tenantB)));
  return row;
}

describe("plano de contas isolado por loja", () => {
  it("dono da loja A não renomeia nem desativa conta da loja B", async () => {
    const before = await rowOfB();
    const result = await updateAccount({ id: accountOfB, name: "Invadida", active: false });
    expect(result.ok).toBe(false);
    expect(await rowOfB()).toEqual(before);
  });

  it("dono da loja A não apaga conta da loja B", async () => {
    const result = await deleteAccount({ id: accountOfB });
    expect(result.ok).toBe(false);
    expect(await rowOfB()).toBeDefined();
  });
});
