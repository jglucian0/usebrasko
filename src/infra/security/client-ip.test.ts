import { describe, expect, it, vi } from "vitest";

vi.mock("@/infra/db", () => ({ db: {} }));

import { getClientIp } from "./rate-limit";

const h = (init: Record<string, string>) => new Headers(init);

describe("getClientIp", () => {
  it("prefere cf-connecting-ip e ignora um x-forwarded-for forjado pelo cliente", () => {
    expect(getClientIp(h({ "cf-connecting-ip": "2.2.2.2", "x-forwarded-for": "1.1.1.1, 2.2.2.2" }))).toBe("2.2.2.2");
  });

  it("sem cf-connecting-ip usa o ÚLTIMO item do x-forwarded-for (o acrescentado pelo proxy)", () => {
    expect(getClientIp(h({ "x-forwarded-for": "6.6.6.6, 3.3.3.3" }))).toBe("3.3.3.3");
  });

  it("cai para x-real-ip e depois para unknown", () => {
    expect(getClientIp(h({ "x-real-ip": "4.4.4.4" }))).toBe("4.4.4.4");
    expect(getClientIp(h({}))).toBe("unknown");
  });
});
