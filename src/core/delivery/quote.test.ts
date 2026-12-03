import { describe, expect, it } from "vitest";

import type { CatalogDeliveryZone } from "../schemas/product";
import { PASSPORT_STORE_ORIGIN as STORE_ORIGIN } from "../themes/passport-travel/identity";
import { PASSPORT_DELIVERY_AREA as AREA } from "./area";
import {
  calculateDeliveryQuote,
  haversineKm,
  normalizeCity,
  resolveDeliveryZone,
  withQuotedFee,
} from "./quote";

const zone = (neighborhood: string, isActive = true, feeCents = 500) =>
  ({ id: neighborhood, neighborhood, isActive, feeCents }) as unknown as CatalogDeliveryZone;

describe("calculateDeliveryQuote", () => {
  const at = (dLat: number, city = "Maringá") => calculateDeliveryQuote(STORE_ORIGIN.lat + dLat, STORE_ORIGIN.lon, city, AREA);

  it("faixas de frete por distância", () => {
    expect(at(0)).toMatchObject({ deliverable: true, feeCents: 699 });
    expect(at(0.04)).toMatchObject({ deliverable: true, feeCents: 699 });
    expect(at(0.05)).toMatchObject({ deliverable: true, feeCents: 999 });
    expect(at(0.065)).toMatchObject({ deliverable: true, feeCents: 1299 });
  });

  it("fora do raio máximo não entrega", () => {
    expect(at(0.08)).toMatchObject({ deliverable: false });
  });

  it("outra cidade não entrega, ignorando acento e caixa", () => {
    expect(at(0, "Londrina")).toMatchObject({ deliverable: false, distanceKm: null });
    expect(at(0, "  MARINGA ")).toMatchObject({ deliverable: true });
  });

  it("coordenadas inválidas não entregam", () => {
    expect(calculateDeliveryQuote(NaN, 0, "Maringá", AREA)).toMatchObject({ deliverable: false, distanceKm: null });
    expect(calculateDeliveryQuote(91, 0, "Maringá", AREA)).toMatchObject({ deliverable: false });
  });
});

describe("helpers de zona", () => {
  it("normalizeCity remove acento, caixa e espaços duplicados", () => {
    expect(normalizeCity("  São  PAULO ")).toBe("sao paulo");
  });

  it("haversine de pontos iguais é 0", () => {
    expect(haversineKm(1, 1, 1, 1)).toBe(0);
  });

  it("resolveDeliveryZone: bairro exato, senão fallback; ignora inativas", () => {
    const zones = [zone("Centro"), zone("Zona 7", false), zone("Demais bairros")];
    expect(resolveDeliveryZone(zones, "centro", "Demais bairros")?.neighborhood).toBe("Centro");
    expect(resolveDeliveryZone(zones, "Zona 7", "Demais bairros")?.neighborhood).toBe("Demais bairros");
    expect(resolveDeliveryZone(zones, null, "Demais bairros")?.neighborhood).toBe("Demais bairros");
    expect(resolveDeliveryZone([zone("Centro")], "Outro", "Demais bairros")).toBeNull();
  });

  it("withQuotedFee troca só a taxa", () => {
    expect(withQuotedFee(zone("Centro"), 999)).toMatchObject({ neighborhood: "Centro", feeCents: 999 });
  });
});
