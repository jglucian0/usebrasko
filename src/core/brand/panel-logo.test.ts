import { describe, expect, it } from "vitest";

import { panelLogoFor } from "./panel-logo";

describe("panelLogoFor", () => {
  it("o logo do painel tem prioridade e é independente do cardápio", () => {
    expect(panelLogoFor("https://cdn/painel.webp", "https://cdn/cardapio.webp")).toBe("https://cdn/painel.webp");
  });
  it("sem logo do painel, usa o do cardápio", () => {
    expect(panelLogoFor(null, "https://cdn/cardapio.webp")).toBe("https://cdn/cardapio.webp");
    expect(panelLogoFor("  ", "https://cdn/cardapio.webp")).toBe("https://cdn/cardapio.webp");
  });
  it("sem nenhum dos dois, nulo (o menu mostra a inicial)", () => {
    expect(panelLogoFor(null, null)).toBeNull();
    expect(panelLogoFor(undefined, "")).toBeNull();
  });
});
