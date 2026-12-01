import type { DeliveryRules } from "../store/delivery-rules";

import { normalizeCity } from "./quote-text";

/**
 * Área de entrega de UMA loja: de onde se mede, até onde se entrega, em que cidade e quanto custa cada faixa.
 * Regra PURA, serializável (vai do servidor para o navegador). A loja de marca própria (Passaporte) mantém as constantes
 * históricas do sistema; as demais usam o que o dono configurou em Áreas e Frete.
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

/** Constantes históricas da Passaporte (Maringá-PR). Mudar aqui muda o frete dela. */
export const DEFAULT_DELIVERY_AREA: DeliveryArea = {
  cityKey: "maringa",
  cityName: "Maringá",
  uf: "PR",
  restrictToCity: true,
  origin: { lat: -23.4139, lon: -51.9378 },
  maxKm: 11,
  tiers: [
    { maxKm: 6.0, feeCents: 699 },
    { maxKm: 8.5, feeCents: 999 },
    { maxKm: 11, feeCents: 1299 },
  ],
  zoneTable: true,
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
  return flagship ? DEFAULT_DELIVERY_AREA : deliveryAreaFromRules(rules);
}

/** Frase "Maringá-PR" / "Manoel Ribas-PR" (sem UF quando não informada). */
export function areaCityLabel(area: DeliveryArea): string {
  return area.uf ? `${area.cityName}-${area.uf}` : area.cityName;
}
