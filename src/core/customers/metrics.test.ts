import { describe, expect, it } from "vitest";

import { buildCustomerMetrics, clampPage, escapeLike, parseCustomerSearch } from "./metrics";

describe("buildCustomerMetrics", () => {
  it("calcula total, ticket médio e último pedido", () => {
    const m = buildCustomerMetrics({ orders: 3, totalCents: 10_000, lastOrderAt: new Date("2026-05-01T12:00:00Z") }, 420);
    expect(m).toEqual({
      orders: 3,
      totalSpentCents: 10_000,
      averageTicketCents: 3333,
      lastOrderAt: "2026-05-01T12:00:00.000Z",
      milesBalance: 420,
    });
  });
  it("cliente sem pedidos nem milhas fica zerado", () => {
    expect(buildCustomerMetrics(undefined, undefined)).toEqual({
      orders: 0,
      totalSpentCents: 0,
      averageTicketCents: 0,
      lastOrderAt: null,
      milesBalance: 0,
    });
  });
  it("nunca mostra saldo de milhas negativo", () => {
    expect(buildCustomerMetrics(undefined, -50).milesBalance).toBe(0);
  });
});

describe("parseCustomerSearch", () => {
  it("usa dígitos só com 3 ou mais", () => {
    expect(parseCustomerSearch("(44) 99833").digits).toBe("4499833");
    expect(parseCustomerSearch("Ana 2").digits).toBe("");
  });
  it("apara e limita o texto", () => {
    expect(parseCustomerSearch("  Maria  ").text).toBe("Maria");
    expect(parseCustomerSearch("x".repeat(200)).text).toHaveLength(60);
  });
});

describe("escapeLike", () => {
  it("escapa %, _ e barra", () => {
    expect(escapeLike("50%_a\\b")).toBe("50\\%\\_a\\\\b");
  });
});

describe("clampPage", () => {
  it("limita ao intervalo válido", () => {
    expect(clampPage("abc", 100)).toBe(1);
    expect(clampPage(0, 100)).toBe(1);
    expect(clampPage(99, 100)).toBe(4);
    expect(clampPage(2, 100)).toBe(2);
    expect(clampPage(5, 0)).toBe(1);
  });
});
