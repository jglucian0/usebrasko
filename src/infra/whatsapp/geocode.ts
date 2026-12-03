import { areaCityLabel, type DeliveryArea } from "@/core/delivery/area";
import { normalizeCity } from "@/core/delivery/quote";

import { photonSearch, UA } from "@/app/api/address/_lib";

export type GeocodedAddress = {
  lat: number;
  lon: number;
  city: string;
  neighborhood: string | null;
  postalCode: string | null;
};

type NominatimHit = {
  lat?: string;
  lon?: string;
  address?: {
    house_number?: string;
    city?: string;
    town?: string;
    village?: string;
    municipality?: string;
    suburb?: string;
    neighbourhood?: string;
    postcode?: string;
  };
};

/**
 * Geocodifica "número + rua" na cidade da loja (o bot não tem o seletor de mapa do site).
 * Mesma estratégia da rota /api/address/geocode: Nominatim estruturado e Photon como reserva.
 * Retorna null se não achar (o bot pede para o cliente confirmar rua/número).
 */
export async function geocodeAddress(street: string, number: string, area: DeliveryArea): Promise<GeocodedAddress | null> {
  /* Sem cidade cadastrada não há onde procurar: melhor não achar do que achar a cidade de outra loja. */
  if (!area.cityName) return null;
  try {
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("street", `${number} ${street}`);
    url.searchParams.set("city", area.cityName);
    if (area.uf) url.searchParams.set("state", area.uf);
    url.searchParams.set("country", "Brasil");
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("limit", "3");
    const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (res.ok) {
      const hits = (await res.json()) as NominatimHit[];
      const inCity = hits.filter((h) => {
        const a = h.address;
        return normalizeCity(a?.city ?? a?.town ?? a?.village ?? a?.municipality ?? "") === area.cityKey;
      });
      const best = inCity.find((h) => h.address?.house_number) ?? inCity[0];
      const lat = Number(best?.lat);
      const lon = Number(best?.lon);
      if (best && Number.isFinite(lat) && Number.isFinite(lon)) {
        return {
          lat,
          lon,
          city: area.cityName,
          neighborhood: best.address?.suburb ?? best.address?.neighbourhood ?? null,
          postalCode: best.address?.postcode?.replace(/\D/g, "").slice(0, 8) || null,
        };
      }
    }
  } catch {
    /* tenta o Photon */
  }

  try {
    const hits = await photonSearch(`${street} ${number} ${areaCityLabel(area).replace("-", " ")}`, 5, area);
    const inCity = hits.filter((h) => normalizeCity(h.city) === area.cityKey);
    const best = inCity.find((h) => h.number === number) ?? inCity[0];
    if (best) {
      return {
        lat: best.lat,
        lon: best.lon,
        city: area.cityName,
        neighborhood: best.neighborhood || null,
        postalCode: best.postalCode || null,
      };
    }
  } catch {
    /* sem resultado */
  }
  return null;
}
