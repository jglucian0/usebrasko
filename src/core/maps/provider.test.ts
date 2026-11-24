import { describe, expect, it } from "vitest";

import { clampTiles, esriTileUrl, FALLBACK_MS, fallbackActive, monthKey, pickMapProvider, shouldFallbackOnErrors } from "./provider";

describe("pickMapProvider", () => {
  it("usa a Esri (satélite) com chave e orçamento sobrando", () => {
    expect(pickMapProvider({ hasKey: true, usedTiles: 10, budgetTiles: 1000 })).toBe("esri");
  });
  it("cai para OSM sem chave, sem orçamento configurado ou orçamento estourado", () => {
    expect(pickMapProvider({ hasKey: false, usedTiles: 0, budgetTiles: 1000 })).toBe("osm");
    expect(pickMapProvider({ hasKey: true, usedTiles: 0, budgetTiles: 0 })).toBe("osm");
    expect(pickMapProvider({ hasKey: true, usedTiles: 1000, budgetTiles: 1000 })).toBe("osm");
    expect(pickMapProvider({ hasKey: true, usedTiles: 5000, budgetTiles: 1000 })).toBe("osm");
  });
});

describe("monthKey", () => {
  it("é o mês em UTC", () => {
    expect(monthKey(new Date("2026-11-30T23:59:00Z"))).toBe("2026-11");
    expect(monthKey(new Date("2026-12-01T00:00:00Z"))).toBe("2026-12");
  });
});

describe("shouldFallbackOnErrors", () => {
  it("troca depois de 3 erros sem carregamentos que compensem", () => {
    expect(shouldFallbackOnErrors({ errors: 3, loaded: 0 })).toBe(true);
    expect(shouldFallbackOnErrors({ errors: 2, loaded: 0 })).toBe(false);
  });
  it("ignora erros esporádicos quando a maioria carrega", () => {
    expect(shouldFallbackOnErrors({ errors: 3, loaded: 30 })).toBe(false);
  });
});

describe("fallbackActive", () => {
  it("vale até o prazo gravado", () => {
    const now = 1_000_000;
    expect(fallbackActive(now + FALLBACK_MS, now)).toBe(true);
    expect(fallbackActive(now - 1, now)).toBe(false);
    expect(fallbackActive(null, now)).toBe(false);
    expect(fallbackActive(Number.NaN, now)).toBe(false);
  });
});

describe("clampTiles", () => {
  it("limita o que o navegador pode informar por chamada", () => {
    expect(clampTiles(50)).toBe(50);
    expect(clampTiles(99999)).toBe(200);
    expect(clampTiles(-5)).toBe(0);
    expect(clampTiles("abc")).toBe(0);
    expect(clampTiles(7.9)).toBe(7);
  });
});

describe("esriTileUrl", () => {
  it("usa o World Imagery no padrão z/y/x do ArcGIS e põe a chave na URL", () => {
    const url = esriTileUrl("abc 123");
    expect(url).toContain("ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}");
    expect(url).toContain("token=abc%20123");
  });
});
