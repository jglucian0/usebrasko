import { beforeEach, describe, expect, it, vi } from "vitest";

let status: { isOpen: boolean; reason: string; hasOverride: boolean } | null = null;
vi.mock("@/actions/admin", () => ({ getAdminStoreStatus: async () => status }));

import { GET } from "./route";

beforeEach(() => {
  status = null;
});

describe("GET /api/admin/store-status", () => {
  it("401 sem sessão", async () => {
    expect((await GET()).status).toBe(401);
  });

  it("devolve o status sem cache", async () => {
    status = { isOpen: true, reason: "OPEN", hasOverride: false };
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual(status);
  });
});
