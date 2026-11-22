import { describe, expect, it, vi } from "vitest";

import { createCustomerNameClient } from "./customer-name-client";

const ok = (name: string | null) => ({ ok: true, json: async () => ({ name }) }) as Response;

describe("createCustomerNameClient", () => {
  it("deduplica chamadas simultâneas em um único fetch", async () => {
    const fetcher = vi.fn(async () => ok("Ana"));
    const client = createCustomerNameClient({ fetcher });
    const [a, b] = await Promise.all([client.get(), client.get()]);
    expect(a).toBe("Ana");
    expect(b).toBe("Ana");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("reaproveita o resultado dentro do TTL e refaz depois", async () => {
    let t = 0;
    const fetcher = vi.fn(async () => ok("Ana"));
    const client = createCustomerNameClient({ fetcher, now: () => t, ttlMs: 30_000 });
    await client.get();
    t = 29_000;
    await client.get();
    expect(fetcher).toHaveBeenCalledTimes(1);
    t = 31_000;
    await client.get();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("invalidate força refetch ignorando o cache HTTP (cache: reload)", async () => {
    const fetcher = vi.fn(async () => ok("Ana"));
    const client = createCustomerNameClient({ fetcher });
    await client.get();
    client.invalidate();
    await client.get();
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher).toHaveBeenLastCalledWith("/api/auth/me", { cache: "reload" });
  });

  it("não cacheia falha: devolve undefined e tenta de novo", async () => {
    const fetcher = vi
      .fn<() => Promise<Response>>()
      .mockRejectedValueOnce(new Error("rede"))
      .mockResolvedValueOnce(ok("Ana"));
    const client = createCustomerNameClient({ fetcher });
    expect(await client.get()).toBeUndefined();
    expect(await client.get()).toBe("Ana");
  });
});
