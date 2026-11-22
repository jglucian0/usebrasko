import { beforeEach, describe, expect, it, vi } from "vitest";

const revalidateTag = vi.fn();
vi.mock("next/cache", () => ({ revalidateTag: (tag: string) => revalidateTag(tag) }));

import { CACHE_TAGS, CACHE_TTL_SECONDS, revalidateStoreCache } from "./cache-tags";

beforeEach(() => revalidateTag.mockClear());

describe("cache-tags", () => {
  it("expõe as tags e TTLs combinados", () => {
    expect(CACHE_TAGS).toEqual({ menu: "menu", storeConfig: "store-config", deliveryRules: "delivery-rules" });
    expect(CACHE_TTL_SECONDS).toEqual({ menu: 300, storeConfig: 120, deliveryRules: 3600 });
  });

  it("revalida cada tag informada uma única vez", () => {
    revalidateStoreCache(CACHE_TAGS.menu, CACHE_TAGS.storeConfig, CACHE_TAGS.menu);
    expect(revalidateTag.mock.calls.map((c) => c[0])).toEqual(["menu", "store-config"]);
  });

  it("não falha quando a infraestrutura de cache lança (a mutação já foi gravada)", () => {
    revalidateTag.mockImplementationOnce(() => {
      throw new Error("sem contexto de cache");
    });
    expect(() => revalidateStoreCache(CACHE_TAGS.menu, CACHE_TAGS.deliveryRules)).not.toThrow();
    expect(revalidateTag).toHaveBeenCalledTimes(2);
  });
});
