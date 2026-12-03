import type { DeliveryRules } from "@/infra/db/schema";
import { PASSPORT_DELIVERY_RULES } from "../themes/passport-travel/identity";

export type { DeliveryBand, DeliveryRules } from "@/infra/db/schema";

/** Loja que ainda não cadastrou a entrega: sem cidade, sem endereço e sem faixa (o dono preenche em Áreas e Frete). */
export const UNCONFIGURED_DELIVERY_RULES: DeliveryRules = {
  restrictToCity: false,
  city: "",
  maxRadiusKm: 5,
  baseAddress: "",
  bands: [],
};

export const DEFAULT_MIN_ORDER_CENTS = 3300;

/** O salvo pela loja vale; sem nada salvo, só a de marca própria tem padrão (o dela). */
export function resolveDeliveryRules(stored: DeliveryRules | null | undefined, flagship = false): DeliveryRules {
  return stored ?? (flagship ? PASSPORT_DELIVERY_RULES : UNCONFIGURED_DELIVERY_RULES);
}

/** Frete para uma distância em km; null = fora do raio de entrega. */
export function feeForDistance(rules: DeliveryRules, km: number): number | null {
  if (km > rules.maxRadiusKm) return null;
  return rules.bands.find((b) => km <= b.maxKm)?.feeCents ?? null;
}
