import { describe, expect, it } from "vitest";

import { findRecipeCycle } from "./recipe-graph";

const graph = (edges: Record<string, string[]>) => new Map(Object.entries(edges));

describe("findRecipeCycle", () => {
  it("produto dentro dele mesmo é ciclo", () => {
    expect(findRecipeCycle("a", ["a"], graph({}))).toBe(true);
  });
  it("A em B e B em A fecha ciclo; direto e indireto", () => {
    expect(findRecipeCycle("a", ["b"], graph({ b: ["a"] }))).toBe(true);
    expect(findRecipeCycle("a", ["b"], graph({ b: ["c"], c: ["a"] }))).toBe(true);
  });
  it("cadeia sem volta e componente compartilhado (losango) não são ciclo", () => {
    expect(findRecipeCycle("combo", ["burger", "refri"], graph({ burger: ["pao"], refri: [], pao: [] }))).toBe(false);
    expect(findRecipeCycle("top", ["l", "r"], graph({ l: ["base"], r: ["base"], base: [] }))).toBe(false);
  });
  it("sem componentes nunca é ciclo", () => {
    expect(findRecipeCycle("a", [], graph({ a: ["a"] }))).toBe(false);
  });
});
