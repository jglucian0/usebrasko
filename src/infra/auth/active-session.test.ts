import { beforeEach, describe, expect, it, vi } from "vitest";

import { fake, type Query } from "@/test/fake-db";

vi.mock("@/infra/db", async () => (await import("@/test/fake-db")).makeDbModule());
vi.mock("./session", () => ({
  getAdminSession: vi.fn(async () => ({ userId: "u1", tenantId: "t1", name: "Op", role: "OWNER" })),
}));

import { getActiveAdminSession, invalidateAdminActiveCache } from "./active-session";

let dbCalls = 0;
let active = true;

beforeEach(() => {
  fake.reset();
  invalidateAdminActiveCache();
  dbCalls = 0;
  active = true;
  fake.handler = (q: Query) => {
    if (q.kind === "select" && q.table === "admin_users") {
      dbCalls++;
      return active ? [{ id: "u1" }] : [];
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
});
