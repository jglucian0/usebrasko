import { describe, expect, it } from "vitest";

import { canLoop, loopShift, stepIndex } from "./carousel-loop";

describe("loopShift", () => {
  it("na cópia do meio não desloca", () => {
    expect([5, 6, 9].map((i) => loopShift(i, 5))).toEqual([0, 0, 0]);
  });

  it("na cópia de trás (início) volta um conjunto adiante", () => {
    expect(loopShift(0, 5)).toBe(1);
    expect(loopShift(4, 5)).toBe(1);
  });

  it("na cópia da frente (fim) volta um conjunto atrás", () => {
    expect(loopShift(10, 5)).toBe(-1);
    expect(loopShift(14, 5)).toBe(-1);
  });

  it("lista vazia não desloca", () => {
    expect(loopShift(0, 0)).toBe(0);
  });
});

describe("canLoop", () => {
  it("só com 3 itens ou mais", () => {
    expect([0, 1, 2, 3, 10].map(canLoop)).toEqual([false, false, false, true, true]);
  });
});

describe("stepIndex", () => {
  it("avança e volta um card por clique", () => {
    expect(stepIndex(7, 1, 15)).toBe(8);
    expect(stepIndex(7, -1, 15)).toBe(6);
  });

  it("não sai da lista", () => {
    expect(stepIndex(0, -1, 15)).toBe(0);
    expect(stepIndex(14, 1, 15)).toBe(14);
    expect(stepIndex(0, 1, 0)).toBe(0);
  });

  it("cliques seguidos acumulam sobre o destino (sem erro de arredondamento)", () => {
    let index = 5;
    for (let i = 0; i < 3; i++) index = stepIndex(index, 1, 15);
    expect(index).toBe(8);
  });
});
