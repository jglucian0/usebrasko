import type { DeliveryRules } from "@/core/store/delivery-rules";

export type FreightSimulation =
  | { ok: true; feeCents: number; bandIndex: number; maxKm: number }
  | { ok: false; reason: "INVALID" | "OUT_OF_RADIUS" | "NO_BAND"; message: string };

/** Lê "5,5" / "5.5" como km; vazio, zero ou negativo é inválido. */
export function parseKmInput(value: string): number | null {
  const n = Number(value.trim().replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Simula o frete de uma distância com as regras (mesmo critério de `feeForDistance`), devolvendo também a
 * faixa usada e, quando recusa, o motivo. As faixas precisam estar em ordem crescente de km.
 */
export function simulateFreight(rules: Pick<DeliveryRules, "maxRadiusKm" | "bands">, km: number | null): FreightSimulation {
  if (km === null || !Number.isFinite(km) || km <= 0) {
    return { ok: false, reason: "INVALID", message: "Informe uma distância em km (ex.: 4,5)." };
  }
  if (km > rules.maxRadiusKm) {
    return { ok: false, reason: "OUT_OF_RADIUS", message: `Fora da área: o raio máximo é ${String(rules.maxRadiusKm).replace(".", ",")} km.` };
  }
  const bandIndex = rules.bands.findIndex((b) => km <= b.maxKm);
  if (bandIndex < 0) return { ok: false, reason: "NO_BAND", message: "Nenhuma faixa de frete cobre esta distância." };
  const band = rules.bands[bandIndex];
  return { ok: true, feeCents: band.feeCents, bandIndex, maxKm: band.maxKm };
}
