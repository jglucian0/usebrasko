/**
 * Cercamento e taxa de entrega por distância (Maringá-PR).
 * Módulo puro: roda no cliente (prévia) e no servidor (valor que vale).
 */
import type { CatalogDeliveryZone } from "../schemas/product";

import { areaCityLabel, DEFAULT_DELIVERY_AREA, type DeliveryArea } from "./area";
import { normalizeCity } from "./quote-text";

export { normalizeCity };

export const STORE_ORIGIN = {
  label: "Av. São Paulo, 123 - Zona 07, Maringá - PR",
  lat: -23.4139,
  lon: -51.9378,
} as const;

/** Fator que converte distância em linha reta numa estimativa de rota urbana. */
export const URBAN_FACTOR = 1.28;
export const MAX_DELIVERY_KM = 11.0;
export const SERVICE_CITY_KEY = "maringa";

/** Faixas de frete (limite superior inclusivo, em km). */
export const FEE_TIERS = [
  { maxKm: 6.0, feeCents: 699 },
  { maxKm: 8.5, feeCents: 999 },
  { maxKm: MAX_DELIVERY_KM, feeCents: 1299 },
] as const;

export const NOT_IN_CITY_MESSAGE = "Entregamos apenas em Maringá-PR.";
export const OUT_OF_RANGE_MESSAGE = `Este endereço está fora da nossa área de entrega (até ${MAX_DELIVERY_KM
  .toFixed(0)} km).`;

export type DeliveryQuote =
  | { deliverable: true; distanceKm: number; feeCents: number }
  | { deliverable: false; distanceKm: number | null; message: string };

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** Distância em linha reta (km) entre dois pontos. */
export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * Frete por distância para um ponto. Sem `area` vale a de marca própria (Maringá-PR, constantes acima); lojas comuns
 * passam a área montada das regras delas (`deliveryAreaFor`).
 */
export function calculateDeliveryQuote(lat: number, lon: number, city: string, area: DeliveryArea = DEFAULT_DELIVERY_AREA): DeliveryQuote {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return { deliverable: false, distanceKm: null, message: "Não foi possível localizar este endereço." };
  }

  if (area.restrictToCity && normalizeCity(city) !== area.cityKey) {
    return { deliverable: false, distanceKm: null, message: `Entregamos apenas em ${areaCityLabel(area)}.` };
  }
  if (!area.origin) {
    return { deliverable: false, distanceKm: null, message: "A loja ainda não definiu o ponto de partida das entregas." };
  }

  const raw = haversineKm(area.origin.lat, area.origin.lon, lat, lon) * URBAN_FACTOR;
  const distanceKm = Math.round(raw * 100) / 100; // as faixas são definidas em centésimos de km

  const tier = distanceKm <= area.maxKm ? area.tiers.find((t) => distanceKm <= t.maxKm) : undefined;
  if (!tier) {
    return { deliverable: false, distanceKm, message: `Este endereço está fora da nossa área de entrega (até ${area.maxKm.toFixed(0)} km).` };
  }

  return { deliverable: true, distanceKm, feeCents: tier.feeCents };
}

/**
 * Zona do banco que representa o endereço (usada para tempo estimado e vínculo do pedido).
 * Bairro conhecido -> sua zona ativa; senão, a zona "Demais bairros". A taxa NÃO vem daqui:
 * é sobrescrita pelo cálculo por distância.
 */
export function resolveDeliveryZone(
  zones: CatalogDeliveryZone[],
  neighborhood: string | null | undefined,
  fallbackName: string,
): CatalogDeliveryZone | null {
  const active = zones.filter((z) => z.isActive);
  const fallbackKey = normalizeCity(fallbackName);
  const fallback = active.find((z) => normalizeCity(z.neighborhood) === fallbackKey) ?? null;
  const regular = active.filter((z) => z !== fallback);

  const wanted = neighborhood ? normalizeCity(neighborhood) : "";
  if (wanted) {
    const exact = regular.find((z) => normalizeCity(z.neighborhood) === wanted);
    if (exact) return exact;
  }
  return fallback;
}

/**
 * Zona "virtual" para a loja que não usa tabela de bairros: o frete vem todo do cálculo por distância, então a zona só
 * carrega o nome do bairro (ou da cidade) e o tempo estimado. Sem id: o pedido não se vincula a nenhuma zona do banco.
 */
export function fallbackZoneFor(area: DeliveryArea, neighborhood: string | null | undefined, estimatedMinutes: number): CatalogDeliveryZone | null {
  if (area.zoneTable) return null;
  return { id: "", neighborhood: neighborhood?.trim() || area.cityName, feeCents: 0, estimatedMinutes, isActive: true };
}

/** Zona com a taxa substituída pelo frete por distância. */
export function withQuotedFee(zone: CatalogDeliveryZone, feeCents: number): CatalogDeliveryZone {
  return { ...zone, feeCents };
}
