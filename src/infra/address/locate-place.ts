import { parseCityLabel } from "@/core/delivery/city";
import { addressQuery, pickHitNearCity, type GeoHit } from "@/core/delivery/locate";

import { searchCities } from "./city-search";

const UA = "brasko-locate/1.0";

export type LocatedPlace = { lat: number; lon: number; precision: "ADDRESS" | "CITY"; label: string };

async function photonHits(query: string, center: { lat: number; lon: number }): Promise<GeoHit[]> {
  const url = new URL("https://photon.komoot.io/api/");
  url.searchParams.set("q", query);
  url.searchParams.set("limit", "8");
  url.searchParams.set("lang", "default");
  // Viés para a cidade da loja: sem ele a busca favorece a região de Maringá.
  url.searchParams.set("lat", String(center.lat));
  url.searchParams.set("lon", String(center.lon));
  const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000), next: { revalidate: 3600 } });
  if (!res.ok) throw new Error(`photon ${res.status}`);
  const data = (await res.json()) as { features?: { geometry?: { coordinates?: [number, number] }; properties?: { name?: string; street?: string; housenumber?: string; city?: string } }[] };
  return (data.features ?? []).flatMap((f) => {
    const [lon, lat] = f.geometry?.coordinates ?? [];
    if (typeof lat !== "number" || typeof lon !== "number") return [];
    const p = f.properties ?? {};
    return [{ lat, lon, label: [p.street ?? p.name, p.housenumber, p.city].filter(Boolean).join(", ") }];
  });
}

async function nominatimHits(query: string): Promise<GeoHit[]> {
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", query);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("countrycodes", "br");
  url.searchParams.set("limit", "6");
  const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000), next: { revalidate: 3600 } });
  if (!res.ok) throw new Error(`nominatim ${res.status}`);
  const data = (await res.json()) as { lat?: string; lon?: string; display_name?: string }[];
  return data.map((d) => ({ lat: Number(d.lat), lon: Number(d.lon), label: d.display_name }));
}

/**
 * Onde abrir o mapa da loja: o ENDEREÇO digitado, procurado dentro da cidade de atendimento. Se o endereço não for
 * achado na cidade (ou estiver vazio), abre no centro da cidade. Nulo só quando nem a cidade é encontrada.
 */
export async function locatePlace(address: string, cityText: string): Promise<LocatedPlace | null> {
  const cityQuery = cityText.trim();
  if (cityQuery.length < 2) return null;
  const parsed = parseCityLabel(cityQuery);
  const cities = await searchCities(cityQuery);
  const city = (parsed ? cities.find((c) => c.uf === parsed.uf) : null) ?? cities[0];
  if (!city) return null;
  const center = { lat: city.lat, lon: city.lon };

  const text = address.trim();
  if (text.length >= 3) {
    const query = addressQuery(text, city.name, city.uf);
    for (const search of [() => photonHits(query, center), () => nominatimHits(query)]) {
      try {
        const hit = pickHitNearCity(await search(), center);
        if (hit) return { lat: hit.lat, lon: hit.lon, precision: "ADDRESS", label: hit.label || text };
      } catch {
        /* tenta o próximo serviço */
      }
    }
  }
  return { lat: center.lat, lon: center.lon, precision: "CITY", label: city.label };
}
