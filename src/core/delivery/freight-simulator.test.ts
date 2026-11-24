import { describe, expect, it } from "vitest";

import { feeForDistance } from "@/core/store/delivery-rules";

import { parseKmInput, simulateFreight } from "./freight-simulator";

const rules = {
  maxRadiusKm: 11,
  bands: [
    { maxKm: 3, feeCents: 600 },
    { maxKm: 6, feeCents: 900 },
    { maxKm: 11, feeCents: 1400 },
  ],
};

describe("parseKmInput", () => {
  it("aceita vírgula e ponto", () => {
    expect(parseKmInput("4,5")).toBe(4.5);
    expect(parseKmInput(" 4.5 ")).toBe(4.5);
  });
  it("recusa vazio, zero, negativo e texto", () => {
    for (const v of ["", "0", "-2", "abc"]) expect(parseKmInput(v)).toBeNull();
  });
});

describe("simulateFreight", () => {
  it("escolhe a faixa e inclui o limite", () => {
    expect(simulateFreight(rules, 3)).toEqual({ ok: true, feeCents: 600, bandIndex: 0, maxKm: 3 });
    expect(simulateFreight(rules, 3.01)).toMatchObject({ ok: true, feeCents: 900, bandIndex: 1 });
    expect(simulateFreight(rules, 11)).toMatchObject({ ok: true, feeCents: 1400, bandIndex: 2 });
  });
  it("recusa fora do raio", () => {
    expect(simulateFreight(rules, 11.1)).toMatchObject({ ok: false, reason: "OUT_OF_RADIUS" });
  });
  it("recusa distância inválida", () => {
    expect(simulateFreight(rules, null)).toMatchObject({ ok: false, reason: "INVALID" });
  });
  it("avisa quando as faixas não cobrem o raio", () => {
    expect(simulateFreight({ maxRadiusKm: 11, bands: [{ maxKm: 5, feeCents: 700 }] }, 8)).toMatchObject({ ok: false, reason: "NO_BAND" });
  });
  it("concorda com feeForDistance", () => {
    const full = { ...rules, restrictToCity: true, city: "Maringá", baseAddress: "" };
    for (const km of [0.5, 3, 4, 6, 7.5, 11, 12]) {
      const sim = simulateFreight(rules, km);
      expect(sim.ok ? sim.feeCents : null).toBe(feeForDistance(full as never, km));
    }
  });
});
