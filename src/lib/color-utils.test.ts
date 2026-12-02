import { describe, expect, it } from "vitest";

import { contrastRatio, isLightColor, LIGHT_FALLBACK_ACCENT, lightSurface, parseHexColor, resolveBackgroundColor } from "./color-utils";

describe("isLightColor", () => {
  it.each(["#FAF6F0", "#FFFFFF", "#F5EFE6", "#F8F5F0", "fff", "#FFEDB4"])("%s é clara", (color) => {
    expect(isLightColor(color)).toBe(true);
  });
  it.each(["#131C16", "#1E120C", "#0F172A", "#000000", "#2C0E04", "#071329"])("%s é escura", (color) => {
    expect(isLightColor(color)).toBe(false);
  });
  it("tons médios continuam no desenho escuro", () => {
    expect(isLightColor("#AABC94")).toBe(false); // sálvia do Armazém
    expect(isLightColor("#F5A623")).toBe(false); // âmbar da Passaporte
  });
  it.each([null, undefined, "", "creme", "#12", "#GGGGGG", "rgb(255,255,255)", "#FAF6F0AA"])("inválido (%s) não é claro", (color) => {
    expect(isLightColor(color as string)).toBe(false);
  });
});

describe("contraste", () => {
  it("preto no branco é 21:1; cor inválida vale 1", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 1);
    expect(contrastRatio("x", "#FFFFFF")).toBe(1);
    expect(parseHexColor("#abc")).toEqual([170, 187, 204]);
  });
});

describe("lightSurface", () => {
  it("fundo claro com cor da loja escura: usa a cor da loja como destaque, com contraste AA em tudo", () => {
    const s = lightSurface("#FAF6F0", "#3B1F14")!;
    expect(s.accent).toBe("#3B1F14");
    expect(s.onAccent).toBe("#FAF6F0");
    for (const color of [s.ink, s.muted, s.accent]) expect(contrastRatio(color, s.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(s.onAccent, s.accent)).toBeGreaterThanOrEqual(4.5);
    expect(s.veil).toBe("rgba(250, 246, 240, 0.88)");
    expect(s.vars["--surface-ink"]).toBe("#1F1612");
  });
  it("cor da loja clara demais (creme sobre creme): cai no marrom-café, nunca texto ilegível", () => {
    const s = lightSurface("#FAF6F0", "#FFEDB4")!;
    expect(s.accent).toBe(LIGHT_FALLBACK_ACCENT);
    expect(contrastRatio(s.accent, s.background)).toBeGreaterThanOrEqual(4.5);
  });
  it("fundo escuro, vazio ou inválido: sem paleta clara (a tela fica como sempre)", () => {
    expect(lightSurface("#1E120C", "#FAF6F0")).toBeNull();
    expect(lightSurface(null, "#000000")).toBeNull();
    expect(lightSurface("creme", "#000000")).toBeNull();
  });
});

describe("resolveBackgroundColor", () => {
  it("lê tenants.theme.background e ignora lixo", () => {
    expect(resolveBackgroundColor({ accent: "#000000", dark: "#000000", background: "#FAF6F0" })).toBe("#FAF6F0");
    expect(resolveBackgroundColor({ background: "#FAF6F0" })).toBe("#FAF6F0");
    expect(resolveBackgroundColor({ background: "creme" })).toBeNull();
    expect(resolveBackgroundColor(null)).toBeNull();
    expect(resolveBackgroundColor("#FAF6F0")).toBeNull();
  });
});
