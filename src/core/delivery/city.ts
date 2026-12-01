/**
 * Busca de cidade (município) para configurar a área de atendimento da loja. Regra PURA: converte a resposta dos
 * serviços de mapa (Photon e, de reserva, Nominatim) em sugestões "Cidade - UF" com o centro do município.
 */
export type CitySuggestion = {
  id: string;
  name: string;
  /** Sigla do estado (PR, SP...). */
  uf: string;
  /** Texto gravado na configuração de entrega: "Manoel Ribas - PR". */
  label: string;
  lat: number;
  lon: number;
};

const STATES: Record<string, string> = {
  acre: "AC", alagoas: "AL", amapa: "AP", amazonas: "AM", bahia: "BA", ceara: "CE", "distrito federal": "DF",
  "espirito santo": "ES", goias: "GO", maranhao: "MA", "mato grosso": "MT", "mato grosso do sul": "MS",
  "minas gerais": "MG", para: "PA", paraiba: "PB", parana: "PR", pernambuco: "PE", piaui: "PI",
  "rio de janeiro": "RJ", "rio grande do norte": "RN", "rio grande do sul": "RS", rondonia: "RO", roraima: "RR",
  "santa catarina": "SC", "sao paulo": "SP", sergipe: "SE", tocantins: "TO",
};
const UFS = new Set(Object.values(STATES));

const strip = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();

/** "Paraná" ou "PR" (qualquer caixa/acento) -> "PR"; desconhecido -> null. */
export function ufOf(state: string | null | undefined): string | null {
  const raw = (state ?? "").trim();
  if (!raw) return null;
  if (UFS.has(raw.toUpperCase()) && raw.length === 2) return raw.toUpperCase();
  return STATES[strip(raw).replace(/^estado d[eo]a? /, "")] ?? null;
}

export function cityLabel(name: string, uf: string): string {
  return `${name.trim()} - ${uf}`;
}

/** "Manoel Ribas - PR" -> { name, uf }; texto sem a sigla -> null. */
export function parseCityLabel(label: string): { name: string; uf: string } | null {
  const match = label.trim().match(/^(.+?)\s*[-–,/]\s*([A-Za-z]{2})$/);
  if (!match) return null;
  const uf = match[2].toUpperCase();
  return UFS.has(uf) ? { name: match[1].trim(), uf } : null;
}

type PhotonFeature = {
  geometry?: { coordinates?: [number, number] };
  properties?: { osm_id?: number; osm_type?: string; osm_key?: string; osm_value?: string; type?: string; name?: string; state?: string; countrycode?: string };
};

const PLACE_VALUES = new Set(["city", "town", "village", "municipality", "hamlet"]);

/** Resultado do Photon -> município. Ignora ruas, praças, bairros e lugares de fora do Brasil. */
export function mapPhotonCity(f: PhotonFeature): CitySuggestion | null {
  const p = f.properties;
  const [lon, lat] = f.geometry?.coordinates ?? [];
  if (!p || typeof lat !== "number" || typeof lon !== "number") return null;
  if (p.countrycode && p.countrycode.toUpperCase() !== "BR") return null;
  if (p.osm_key !== "place" || !PLACE_VALUES.has(p.osm_value ?? "")) return null;
  const name = p.name?.trim();
  const uf = ufOf(p.state);
  if (!name || !uf) return null;
  return { id: `${p.osm_type ?? "x"}${p.osm_id ?? ""}`, name, uf, label: cityLabel(name, uf), lat, lon };
}

type NominatimResult = {
  place_id?: number;
  lat?: string;
  lon?: string;
  category?: string;
  type?: string;
  addresstype?: string;
  name?: string;
  address?: { municipality?: string; city?: string; town?: string; village?: string; state?: string; country_code?: string; "ISO3166-2-lvl4"?: string };
};

/** Resultado do Nominatim (reserva) -> município. */
export function mapNominatimCity(r: NominatimResult): CitySuggestion | null {
  const a = r.address;
  const lat = Number(r.lat);
  const lon = Number(r.lon);
  if (!a || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (a.country_code && a.country_code.toLowerCase() !== "br") return null;
  const kind = r.addresstype ?? r.type ?? "";
  if (!["city", "town", "village", "municipality", "administrative", "hamlet"].includes(kind)) return null;
  const name = (r.name || a.municipality || a.city || a.town || a.village || "").trim();
  const uf = ufOf(a.state) ?? ufOf(a["ISO3166-2-lvl4"]?.split("-")[1]);
  if (!name || !uf) return null;
  return { id: `n${r.place_id ?? ""}`, name, uf, label: cityLabel(name, uf), lat, lon };
}

/** Sem repetir a mesma cidade (nome + UF), no máximo `limit`. */
export function uniqueCities(list: Array<CitySuggestion | null>, limit = 6): CitySuggestion[] {
  const seen = new Set<string>();
  const out: CitySuggestion[] = [];
  for (const city of list) {
    if (!city) continue;
    const key = `${strip(city.name)}|${city.uf}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(city);
    if (out.length >= limit) break;
  }
  return out;
}
