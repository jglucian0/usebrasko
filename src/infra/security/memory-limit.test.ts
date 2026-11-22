import { describe, expect, it } from "vitest";

import { createMemoryLimiter } from "./memory-limit";

describe("createMemoryLimiter (sem banco)", () => {
  it("libera até o limite dentro da janela e bloqueia o resto", () => {
    const l = createMemoryLimiter({ limit: 3, windowMs: 600_000 });
    expect([1, 2, 3, 4].map(() => l.hit("a", 0).allowed)).toEqual([true, true, true, false]);
  });

  it("chaves diferentes não se afetam", () => {
    const l = createMemoryLimiter({ limit: 1, windowMs: 1000 });
    expect(l.hit("a", 0).allowed).toBe(true);
    expect(l.hit("b", 0).allowed).toBe(true);
    expect(l.hit("a", 1).allowed).toBe(false);
  });

  it("a janela expira e o contador recomeça; informa quanto falta", () => {
    const l = createMemoryLimiter({ limit: 1, windowMs: 1000 });
    l.hit("a", 0);
    expect(l.hit("a", 400)).toEqual({ allowed: false, retryAfterSeconds: 1 });
    expect(l.hit("a", 1000).allowed).toBe(true);
  });

  it("não cresce sem limite: descarta as chaves mais antigas", () => {
    const l = createMemoryLimiter({ limit: 1, windowMs: 1000, maxKeys: 3 });
    for (let i = 0; i < 10; i++) l.hit(`k${i}`, i);
    expect(l.size()).toBeLessThanOrEqual(3);
  });
});
