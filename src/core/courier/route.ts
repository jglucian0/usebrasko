import { haversineKm, URBAN_FACTOR } from "../delivery/quote";

export type Stop = { id: string; lat: number | null; lon: number | null };
export type Origin = { lat: number; lon: number };

/** Velocidade média urbana de moto (km/h) e tempo parado em cada entrega (min), para a estimativa. */
export const AVG_SPEED_KMH = 25;
export const STOP_MINUTES = 3;

const hasPoint = (s: Stop): s is Stop & { lat: number; lon: number } => s.lat !== null && s.lon !== null;

/** Vizinho mais próximo: da loja vai à parada mais perto, dali à mais perto das que restam, e assim por diante. Sem coordenada vai ao fim. */
export function orderStopsNearestFirst<T extends Stop>(origin: Origin, stops: readonly T[]): T[] {
  const withPoint = stops.filter(hasPoint) as (T & { lat: number; lon: number })[];
  const without = stops.filter((s) => !hasPoint(s));
  const result: T[] = [];
  let cur = origin;
  while (withPoint.length > 0) {
    let best = 0;
    let bestKm = Infinity;
    withPoint.forEach((s, i) => {
      const km = haversineKm(cur.lat, cur.lon, s.lat, s.lon);
      if (km < bestKm) {
        bestKm = km;
        best = i;
      }
    });
    const [next] = withPoint.splice(best, 1);
    result.push(next);
    cur = { lat: next.lat, lon: next.lon };
  }
  return [...result, ...without];
}

/** Move a parada `id` uma posição para cima (-1) ou para baixo (1). Devolve nova lista; fora dos limites, a mesma ordem. */
export function moveStop(ids: readonly string[], id: string, dir: -1 | 1): string[] {
  const next = [...ids];
  const i = next.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= next.length) return next;
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** "1ª PARADA", "2ª PARADA"... */
export const stopBadge = (position: number) => `${position}ª PARADA`;

/** Distância aproximada da loja até o ponto (linha reta com fator urbano), em km com 1 casa; null sem coordenada. */
export function approxDistanceFromStoreKm(origin: Origin, lat: number | null, lon: number | null): number | null {
  if (lat === null || lon === null) return null;
  return Math.round(haversineKm(origin.lat, origin.lon, lat, lon) * URBAN_FACTOR * 10) / 10;
}

export type RouteLeg = {
  id: string;
  distanceKm: number | null;
  etaMinutes: number | null;
  /** Minutos desde a saída da loja até chegar nesta parada. */
  cumulativeMinutes: number | null;
};

/** Distância (estimativa urbana) e tempo de cada trecho, na ordem recebida. */
export function estimateRoute(origin: Origin, stops: readonly Stop[]): RouteLeg[] {
  let cur: Origin = origin;
  let acc = 0;
  return stops.map((s) => {
    // Parada sem ponto no mapa não tem trecho estimado, mas também não interrompe as seguintes:
    // o cálculo segue do último ponto conhecido (a parada ainda gasta o tempo de entrega).
    if (!hasPoint(s)) {
      acc += STOP_MINUTES;
      return { id: s.id, distanceKm: null, etaMinutes: null, cumulativeMinutes: null };
    }
    const km = Math.round(haversineKm(cur.lat, cur.lon, s.lat, s.lon) * URBAN_FACTOR * 10) / 10;
    const eta = Math.max(1, Math.round((km / AVG_SPEED_KMH) * 60));
    acc += eta + STOP_MINUTES;
    cur = { lat: s.lat, lon: s.lon };
    return { id: s.id, distanceKm: km, etaMinutes: eta, cumulativeMinutes: acc - STOP_MINUTES };
  });
}
