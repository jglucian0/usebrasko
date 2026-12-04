import { describe, expect, it } from "vitest";

import { circularOffset, dragSteps, loopCopies, wrapIndex } from "./carousel";

describe("carrossel circular", () => {
  it("com o primeiro ativo, metade fica à direita e metade à esquerda", () => {
    expect(Array.from({ length: 7 }, (_, i) => circularOffset(i, 0, 7))).toEqual([0, 1, 2, 3, -3, -2, -1]);
  });
  it("funciona com quantidade par e com um item só", () => {
    expect(Array.from({ length: 4 }, (_, i) => circularOffset(i, 3, 4))).toEqual([1, -2, -1, 0]);
    expect(circularOffset(0, 0, 1)).toBe(0);
  });
  it("repete a lista só quando há itens suficientes", () => {
    expect([1, 3, 5, 7, 12].map((n) => loopCopies(n))).toEqual([1, 1, 3, 2, 1]);
  });
  it("arrasto curto não anda; para a esquerda avança, para a direita volta", () => {
    expect(dragSteps(20, 300)).toBe(0);
    expect(dragSteps(-60, 300)).toBe(1);
    expect(dragSteps(60, 300)).toBe(-1);
    expect(dragSteps(-700, 300)).toBe(2);
  });
  it("andar dá a volta nos dois sentidos", () => {
    expect(wrapIndex(0, -1, 7)).toBe(6);
    expect(wrapIndex(6, 1, 7)).toBe(0);
  });
});
