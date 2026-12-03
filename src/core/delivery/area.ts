import type { DeliveryRules } from "../store/delivery-rules";

import { normalizeCity } from "./quote-text";
import { PASSPORT_DELIVERY_RULES, PASSPORT_STORE_ORIGIN } from "../themes/passport-travel/identity";

/**
 * Área de entrega de UMA loja: de onde se mede, até onde se entrega, em que cidade e quanto custa cada faixa.
 * Regra PURA, serializável (vai do servidor para o navegador). A loja de marca própria mantém as constantes
 * históricas dela; as demais usam o que o dono configurou em Áreas e Frete.
 */
export type DeliveryArea = {
  /** Nome normalizado da cidade (sem acento, minúsculo), para comparar com a cidade do endereço. */
  cityKey: string;
  cityName: string;
  uf: string;
  /** Só atende dentro da cidade (recusa endereço de fora mesmo dentro do raio). */
  restrictToCity: boolean;
  /** De onde a distância é medida; nulo = a loja ainda não marcou o ponto no mapa. */
  origin: { lat: number; lon: number } | null;
  maxKm: number;
  tiers: { maxKm: number; feeCents: number }[];
  /** Usa a tabela de bairros (zonas) para tempo estimado e vínculo do pedido; as lojas novas não têm bairros cadastrados. */
  zoneTable: boolean;
};

/** Área histórica da loja de marca própria (constantes no tema PASSPORT_TRAVEL). Mudar lá muda o frete dela. */
export const PASSPORT_DELIVERY_AREA: DeliveryArea = {
  cityKey: normalizeCity(PASSPORT_DELIVERY_RULES.city.split(" - ")[0]),
  cityName: PASSPORT_DELIVERY_RULES.city.split(" - ")[0],
  uf: PASSPORT_DELIVERY_RULES.city.split(" - ")[1],
  restrictToCity: PASSPORT_DELIVERY_RULES.restrictToCity,
  origin: { lat: PASSPORT_STORE_ORIGIN.lat, lon: PASSPORT_STORE_ORIGIN.lon },
  maxKm: PASSPORT_DELIVERY_RULES.maxRadiusKm,
  tiers: PASSPORT_DELIVERY_RULES.bands.map((b) => ({ ...b })),
  zoneTable: true,
};

/** Loja sem área conhecida: nada é entregável. É o único valor implícito (nunca a cidade de outra loja). */
export const UNCONFIGURED_DELIVERY_AREA: DeliveryArea = {
  cityKey: "",
  cityName: "",
  uf: "",
  restrictToCity: false,
  origin: null,
  maxKm: 0,
  tiers: [],
  zoneTable: false,
};

/** "Manoel Ribas - PR", "Manoel Ribas Pr" ou só "Manoel Ribas" -> nome e UF (a UF pode faltar). */
export function parseServiceCity(text: string): { name: string; uf: string | null } {
  const raw = text.trim();
  const match = raw.match(/^(.+?)(?:\s*[-–,/]\s*|\s+)([A-Za-z]{2})$/);
  if (match) return { name: match[1].trim(), uf: match[2].toUpperCase() };
  return { name: raw, uf: null };
}

/** Área de entrega a partir do que o dono configurou. */
export function deliveryAreaFromRules(rules: DeliveryRules): DeliveryArea {
  const { name, uf } = parseServiceCity(rules.city);
  const hasPin = typeof rules.baseLatitude === "number" && typeof rules.baseLongitude === "number";
  return {
    cityKey: normalizeCity(name),
    cityName: name,
    uf: uf ?? "",
    restrictToCity: rules.restrictToCity,
    origin: hasPin ? { lat: rules.baseLatitude as number, lon: rules.baseLongitude as number } : null,
    maxKm: rules.maxRadiusKm,
    tiers: [...rules.bands].sort((a, b) => a.maxKm - b.maxKm).map((b) => ({ maxKm: b.maxKm, feeCents: b.feeCents })),
    zoneTable: false,
  };
}

/** A de marca própria fica com as constantes de sempre; as outras usam as regras da loja. */
export function deliveryAreaFor(flagship: boolean, rules: DeliveryRules): DeliveryArea {
  return flagship ? PASSPORT_DELIVERY_AREA : deliveryAreaFromRules(rules);
}

/** Frase "Maringá-PR" / "Cidade-UF" (sem UF quando não informada). */
export function areaCityLabel(area: DeliveryArea): string {
  return area.uf ? `${area.cityName}-${area.uf}` : area.cityName;
}
