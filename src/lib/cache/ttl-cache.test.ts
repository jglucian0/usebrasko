import { describe, expect, it } from "vitest";

import { createTtlCache } from "./ttl-cache";

function clock(start = 1_000) {
  let t = start;
  return { now: () => t, advance: (ms: number) => void (t += ms) };
}

describe("createTtlCache", () => {
  it("devolve o valor dentro do TTL e expira depois", () => {
    const c = clock();
    const cache = createTtlCache<string>({ ttlMs: 30_000, now: c.now });
    cache.set("a", "x");
    c.advance(29_999);
    expect(cache.get("a")).toBe("x");
    c.advance(1);
    expect(cache.get("a")).toBeUndefined();
  });

  it("guarda valores falsy (false) sem confundir com ausência", () => {
    const cache = createTtlCache<boolean>({ ttlMs: 1000 });
    cache.set("a", false);
    expect(cache.get("a")).toBe(false);
  });

  it("delete e clear removem entradas", () => {
    const cache = createTtlCache<number>({ ttlMs: 1000 });
    cache.set("a", 1);
    cache.set("b", 2);
    cache.delete("a");
    expect(cache.get("a")).toBeUndefined();
    expect(cache.get("b")).toBe(2);
    cache.clear();
    expect(cache.get("b")).toBeUndefined();
  });

  it("limita o tamanho descartando as entradas mais antigas", () => {
    const cache = createTtlCache<number>({ ttlMs: 1000, maxEntries: 2 });
    cache.set("a", 1);
    cache.set("b", 2);
    cache.set("c", 3);
    expect(cache.get("a")).toBeUndefined();
    expect(cache.get("b")).toBe(2);
    expect(cache.get("c")).toBe(3);
  });
});
