import { describe, expect, it } from "vitest";

import { isUndefinedTable, isUniqueViolation } from "./errors";

describe("isUniqueViolation", () => {
  it("erro do driver com code 23505", () => {
    expect(isUniqueViolation(Object.assign(new Error("dup"), { code: "23505" }))).toBe(true);
  });

  it("erro embrulhado pelo Drizzle (code só na cause)", () => {
    const inner = Object.assign(new Error("duplicate key"), { code: "23505" });
    const wrapped = Object.assign(new Error("Failed query: insert ..."), { cause: inner });
    expect(isUniqueViolation(wrapped)).toBe(true);
  });

  it("cause aninhada em mais de um nível", () => {
    const inner = Object.assign(new Error("x"), { code: "23505" });
    expect(isUniqueViolation({ cause: { cause: inner } })).toBe(true);
  });

  it("outros códigos e valores estranhos não são violação de unicidade", () => {
    expect(isUniqueViolation(Object.assign(new Error("fk"), { code: "23503" }))).toBe(false);
    expect(isUniqueViolation(new Error("23505 no texto não vale"))).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
    expect(isUniqueViolation("23505")).toBe(false);
  });

  it("cadeia circular não trava", () => {
    const a: { cause?: unknown } = {};
    a.cause = a;
    expect(isUniqueViolation(a)).toBe(false);
  });
});

describe("isUndefinedTable", () => {
  it("reconhece 42P01 direto e embrulhado em cause (Drizzle)", () => {
    expect(isUndefinedTable(Object.assign(new Error("x"), { code: "42P01" }))).toBe(true);
    expect(isUndefinedTable({ message: "Failed query", cause: { code: "42P01" } })).toBe(true);
  });

  it("outros erros não valem", () => {
    expect(isUndefinedTable(Object.assign(new Error("x"), { code: "42703" }))).toBe(false);
    expect(isUndefinedTable(null)).toBe(false);
    expect(isUndefinedTable("42P01")).toBe(false);
  });
});
