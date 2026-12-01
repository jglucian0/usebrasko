import { haversineKm } from "./quote";

/** Quão longe do centro da cidade um endereço ainda conta como "da cidade" (municípios grandes chegam a ~35 km de ponta a ponta). */
export const CITY_RADIUS_KM = 40;

export type GeoHit = { lat: number; lon: number; label?: string };

/**
 * Entre os resultados de um serviço de mapa, o primeiro que cai DENTRO da cidade (perto do centro dela).
 * Resultado de outra cidade com o mesmo nome de rua é descartado: foi assim que o mapa "pulava" para outro município.
 */
export function pickHitNearCity(hits: GeoHit[], center: { lat: number; lon: number }, maxKm = CITY_RADIUS_KM): GeoHit | null {
  for (const hit of hits) {
    if (!Number.isFinite(hit.lat) || !Number.isFinite(hit.lon)) continue;
    if (haversineKm(center.lat, center.lon, hit.lat, hit.lon) <= maxKm) return hit;
  }
  return null;
}

/** Texto que vai ao serviço de mapa: "Rua 7 de Setembro, 951, Manoel Ribas, PR" (sem vírgulas sobrando). */
export function addressQuery(address: string, cityName: string, uf: string | null): string {
  return [address.replace(/\s+,/g, ",").replace(/\s+/g, " ").trim(), cityName.trim(), uf ?? ""].filter(Boolean).join(", ");
}
