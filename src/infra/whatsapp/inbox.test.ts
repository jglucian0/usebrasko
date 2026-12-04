import { beforeEach, describe, expect, it, vi } from "vitest";

const returning = vi.fn();
vi.mock("@/infra/db", () => ({
  db: {
    insert: () => ({
      values: () => ({ onConflictDoNothing: () => ({ returning }) }),
    }),
  },
}));
import { bufferInbound as buffer } from "./inbox";
import { runWithTenantScope } from "./tenant-scope";

/* Toda mensagem entra no buffer de UMA loja: a do escopo. */
const bufferInbound = (...args: Parameters<typeof buffer>) => runWithTenantScope({ tenantId: "loja-1" }, () => buffer(...args));

const msg = (wamid: string) => ({
  wamid,
  phone: "5543999999999",
  mediaType: "text" as const,
  content: "oi",
  raw: {},
});

describe("bufferInbound (deduplicação por wamid)", () => {
  beforeEach(() => {
    returning.mockReset();
  });

  it("mensagem nova entra no buffer", async () => {
    returning.mockResolvedValueOnce([{ id: "1" }]);
    const fresh = await bufferInbound([msg("w1")]);
    expect(fresh).toHaveLength(1);
  });

  it("wamid repetido (conflito) é descartado sem reprocessar", async () => {
    returning.mockResolvedValueOnce([]);
    const fresh = await bufferInbound([msg("w1")]);
    expect(fresh).toHaveLength(0);
  });
});
