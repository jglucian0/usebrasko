import { describe, expect, it } from "vitest";

import { calculateCmvDivergence, findLowStock } from "./cmv";

describe("calculateCmvDivergence", () => {
  it("real acima do teórico em mais de 3% = alerta de perda", () => {
    const r = calculateCmvDivergence({ theoreticalCents: 100_000, realCents: 105_000 });
    expect(r).toMatchObject({ status: "ALERT", divergenceCents: 5_000, divergencePct: 5 });
  });

  it("até 3% é tolerado (3% exato não alerta)", () => {
    expect(calculateCmvDivergence({ theoreticalCents: 100_000, realCents: 103_000 }).status).toBe("OK");
    expect(calculateCmvDivergence({ theoreticalCents: 100_000, realCents: 103_001 }).status).toBe("ALERT");
  });

  it("real abaixo do teórico (sobra) não é perda, mas é sinalizado", () => {
    const r = calculateCmvDivergence({ theoreticalCents: 100_000, realCents: 90_000 });
    expect(r).toMatchObject({ status: "BELOW", divergenceCents: -10_000, divergencePct: -10 });
  });

  it("sem CMV real (inventário não informado) não há como comparar", () => {
    expect(calculateCmvDivergence({ theoreticalCents: 100_000, realCents: null }).status).toBe("NO_REAL");
  });

  it("sem CMV teórico (sem fichas ou sem vendas) não há como comparar", () => {
    expect(calculateCmvDivergence({ theoreticalCents: 0, realCents: 5_000 }).status).toBe("NO_THEORETICAL");
  });

  it("limite configurável", () => {
    expect(calculateCmvDivergence({ theoreticalCents: 100_000, realCents: 106_000, thresholdPct: 10 }).status).toBe("OK");
  });
});

describe("findLowStock", () => {
  const list = [
    { id: "a", name: "Pão", baseUnit: "UN" as const, currentStockBaseQty: 10, minStockBaseQty: 50, active: true },
    { id: "b", name: "Carne", baseUnit: "G" as const, currentStockBaseQty: 5_000, minStockBaseQty: 5_000, active: true },
    { id: "c", name: "Queijo", baseUnit: "G" as const, currentStockBaseQty: 9_000, minStockBaseQty: 2_000, active: true },
    { id: "d", name: "Inativo", baseUnit: "G" as const, currentStockBaseQty: 0, minStockBaseQty: 100, active: false },
    { id: "e", name: "Sem mínimo", baseUnit: "G" as const, currentStockBaseQty: 0, minStockBaseQty: 0, active: true },
  ];

  it("alerta quando o estoque está no mínimo ou abaixo; ignora inativo e sem mínimo", () => {
    expect(findLowStock(list).map((i) => i.id)).toEqual(["a", "b"]);
  });
  it("marca esgotado (zero ou negativo) e ordena do mais crítico", () => {
    const r = findLowStock([...list, { id: "f", name: "Bacon", baseUnit: "G" as const, currentStockBaseQty: -30, minStockBaseQty: 100, active: true }]);
    expect(r[0]).toMatchObject({ id: "f", depleted: true });
    expect(r.find((i) => i.id === "a")?.depleted).toBe(false);
  });
});
