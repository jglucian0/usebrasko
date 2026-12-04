import { describe, expect, it } from "vitest";

import { centsFromInput, formatCents, formatWholeReais } from "./money-input";

describe("campo de dinheiro", () => {
  it("digitação vira centavos inteiros", () => {
    expect(centsFromInput("R$ 1.234,56")).toBe(123_456);
    expect(centsFromInput("0007")).toBe(7);
    expect(centsFromInput("0")).toBe(0);
    expect(centsFromInput("R$ ")).toBeNull();
    expect(centsFromInput("9".repeat(30))).toBe(99_999_999_999);
  });
  it("formata em reais", () => {
    expect(formatCents(123_456_789)).toBe("R$ 1.234.567,89");
    expect(formatCents(-5)).toBe("-R$ 0,05");
    expect(formatWholeReais(5_000_000)).toBe("R$ 50.000");
  });
});
