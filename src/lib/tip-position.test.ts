import { describe, expect, it } from "vitest";

import { tipPosition } from "./tip-position";

const vp = { width: 400, height: 700 };
const tip = { width: 256, height: 80 };

describe("tipPosition", () => {
  it("centraliza abaixo do ícone", () => {
    const p = tipPosition({ left: 200, top: 100, width: 16, height: 16 }, vp, tip);
    expect(p).toEqual({ left: 208 - 128, top: 124, placement: "below" });
  });
  it("não vaza pela esquerda nem pela direita", () => {
    expect(tipPosition({ left: 2, top: 100, width: 16, height: 16 }, vp, tip).left).toBe(8);
    expect(tipPosition({ left: 395, top: 100, width: 16, height: 16 }, vp, tip).left).toBe(400 - 256 - 8);
  });
  it("sem espaço embaixo, abre para cima", () => {
    const p = tipPosition({ left: 200, top: 650, width: 16, height: 16 }, vp, tip);
    expect(p.placement).toBe("above");
    expect(p.top).toBe(650 - 8 - 80);
  });
  it("tela estreita: o balão encolhe para caber", () => {
    const p = tipPosition({ left: 100, top: 100, width: 16, height: 16 }, { width: 200, height: 700 }, tip);
    expect(p.left).toBe(8);
  });
  it("sem espaço em cima nem embaixo: fica embaixo", () => {
    expect(tipPosition({ left: 100, top: 20, width: 16, height: 16 }, { width: 400, height: 100 }, tip).placement).toBe("below");
  });
});
