import { mapNominatimCity, mapPhotonCity, uniqueCities, type CitySuggestion } from "@/core/delivery/city";

const UA = "brasko-city-search/1.0";
/** Caixa que cobre o Brasil: o Photon só devolve lugares daqui. */
const BRAZIL_BBOX = "-74,-34,-34,6";

async function photonCities(query: string): Promise<CitySuggestion[]> {
  const url = new URL("https://photon.komoot.io/api/");
  url.searchParams.set("q", query);
  url.searchParams.set("limit", "12");
  url.searchParams.set("lang", "default"); // o Photon não aceita "pt"; "default" traz os nomes locais
  url.searchParams.set("bbox", BRAZIL_BBOX);
  const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000), next: { revalidate: 86400 } });
  if (!res.ok) throw new Error(`photon ${res.status}`);
  const data = (await res.json()) as { features?: Parameters<typeof mapPhotonCity>[0][] };
  return uniqueCities((data.features ?? []).map(mapPhotonCity));
}

async function nominatimCities(query: string): Promise<CitySuggestion[]> {
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", query);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("countrycodes", "br");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("limit", "10");
  const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000), next: { revalidate: 86400 } });
  if (!res.ok) throw new Error(`nominatim ${res.status}`);
  const data = (await res.json()) as Parameters<typeof mapNominatimCity>[0][];
  return uniqueCities(data.map(mapNominatimCity));
}

/**
 * Procura municípios brasileiros pelo nome (digitado com ou sem "- UF"). Usa o Photon e, se ele falhar ou não achar
 * nenhuma cidade, o Nominatim. Lança erro só quando os dois serviços estão fora.
 */
export async function searchCities(query: string): Promise<CitySuggestion[]> {
  // "Manoel Ribas - PR" vira "Manoel Ribas PR": o serviço entende melhor sem o hífen.
  const text = query.replace(/\s*[-–,/]\s*/g, " ").replace(/\s+/g, " ").trim();
  try {
    const found = await photonCities(text);
    if (found.length > 0) return found.slice(0, 6);
  } catch {
    /* tenta a reserva */
  }
  return (await nominatimCities(text)).slice(0, 6);
}
