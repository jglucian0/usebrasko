import { describe, expect, it } from "vitest";

import { clampSwipeOffset, isSwipeComplete, swipeProgress } from "./swipe";

describe("swipe to confirm", () => {
  it("calcula o progresso entre 0 e 1", () => {
    expect(swipeProgress(50, 200)).toBe(0.25);
    expect(swipeProgress(-10, 200)).toBe(0);
    expect(swipeProgress(500, 200)).toBe(1);
  });

  it("sem trilho medido não confirma", () => {
    expect(swipeProgress(10, 0)).toBe(0);
    expect(isSwipeComplete(10, 0)).toBe(false);
  });

  it("só confirma a partir de 85% do trilho", () => {
    expect(isSwipeComplete(169, 200)).toBe(false);
    expect(isSwipeComplete(170, 200)).toBe(true);
    expect(isSwipeComplete(200, 200)).toBe(true);
  });

  it("prende o polegar dentro do trilho", () => {
    expect(clampSwipeOffset(-5, 200)).toBe(0);
    expect(clampSwipeOffset(120, 200)).toBe(120);
    expect(clampSwipeOffset(300, 200)).toBe(200);
  });
});
