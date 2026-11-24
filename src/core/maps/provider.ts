export type MapProvider = "esri" | "osm";

/** Depois deste prazo sem erro de tile o app volta a tentar a Esri (cobre virada de mês e correção de chave). */
export const FALLBACK_MS = 6 * 60 * 60 * 1000;
export const MAX_TILES_PER_REPORT = 200;

/** Esri (satélite) quando há chave e ainda sobra orçamento do mês; senão OSM. Orçamento 0 = Esri desligada. */
export function pickMapProvider(input: { hasKey: boolean; usedTiles: number; budgetTiles: number }): MapProvider {
  if (!input.hasKey || input.budgetTiles <= 0) return "osm";
  return input.usedTiles < input.budgetTiles ? "esri" : "osm";
}

/** Mês de cobrança (UTC), ex.: "2026-11". */
export function monthKey(date: Date): string {
  return date.toISOString().slice(0, 7);
}

/** Erros de tile (cota esgotada, chave inválida, rede) que passam de 3 e superam os carregamentos: o provedor falhou, troca. */
export function shouldFallbackOnErrors(input: { errors: number; loaded: number }): boolean {
  return input.errors >= 3 && input.loaded < input.errors;
}

export function fallbackActive(until: number | null, now: number): boolean {
  return until !== null && Number.isFinite(until) && until > now;
}

/** O navegador informa quantos tiles carregou; aceita só um inteiro razoável por chamada. */
export function clampTiles(value: unknown): number {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, MAX_TILES_PER_REPORT);
}

/** Imagem de satélite (World Imagery) em tiles de 256 px; no padrão do ArcGIS a ordem é z/y/x. */
export function esriTileUrl(apiKey: string): string {
  return `https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=${encodeURIComponent(apiKey)}`;
}
