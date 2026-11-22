import { beforeEach, describe, expect, it, vi } from "vitest";

import { fake, type Query } from "@/test/fake-db";

const tokenVersionInToken = vi.hoisted(() => ({ value: 0 }));

vi.mock("@/infra/db", async () => (await import("@/test/fake-db")).makeDbModule());
vi.mock("./session", () => ({
  getAdminSession: vi.fn(async () => ({ userId: "u1", tenantId: "t1", name: "Op", role: "OWNER", tokenVersion: tokenVersionInToken.value })),
}));

import { getActiveAdminSession, invalidateAdminActiveCache } from "./active-session";

let dbCalls = 0;
let active = true;
let dbVersion = 0;

beforeEach(() => {
  fake.reset();
  invalidateAdminActiveCache();
  dbCalls = 0;
  active = true;
  dbVersion = 0;
  tokenVersionInToken.value = 0;
  fake.handler = (q: Query) => {
    if (q.kind === "select" && q.table === "admin_users") {
      dbCalls++;
      return active ? [{ id: "u1", tokenVersion: dbVersion }] : [];
    }
    return [];
  };
});

describe("getActiveAdminSession", () => {
  it("consulta o banco uma vez e reaproveita dentro do TTL", async () => {
    await getActiveAdminSession();
    await getActiveAdminSession();
    expect(dbCalls).toBe(1);
  });

  it("invalidar o usuário força nova consulta (desativação/logout)", async () => {
    expect(await getActiveAdminSession()).not.toBeNull();
    active = false;
    invalidateAdminActiveCache("t1", "u1");
    expect(await getActiveAdminSession()).toBeNull();
    expect(dbCalls).toBe(2);
  });

  it("token de versão antiga (logout/revogação) é recusado", async () => {
    tokenVersionInToken.value = 0;
    dbVersion = 1;
    expect(await getActiveAdminSession()).toBeNull();
  });

  it("token da versão atual passa", async () => {
    tokenVersionInToken.value = 3;
    dbVersion = 3;
    expect(await getActiveAdminSession()).not.toBeNull();
  });
});
