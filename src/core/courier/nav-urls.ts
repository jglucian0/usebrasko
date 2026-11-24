export type NavPoint = { lat: number; lon: number };
/** Ponto da rota: coordenada exata ou, sem ela, o endereço escrito (o Google resolve). */
export type NavStop = NavPoint | string;

/** O Google Maps aceita no máximo 9 waypoints (fora origem e destino) por link. */
export const MAX_GOOGLE_WAYPOINTS = 9;

const pt = (p: NavStop) => (typeof p === "string" ? encodeURIComponent(p) : `${p.lat},${p.lon}`);

/** Rota completa da saída no Google Maps: loja → paradas na ordem. Passando do limite, o excedente fica de fora do traçado. */
export function googleMapsRouteUrl(origin: NavPoint, stops: readonly NavStop[]): string | null {
  if (stops.length === 0) return null;
  const usable = stops.slice(0, MAX_GOOGLE_WAYPOINTS + 1);
  const destination = usable[usable.length - 1];
  const waypoints = usable.slice(0, -1);
  const params = [`api=1`, `origin=${pt(origin)}`, `destination=${pt(destination)}`];
  if (waypoints.length > 0) params.push(`waypoints=${waypoints.map(pt).join("|")}`);
  params.push("travelmode=driving");
  return `https://www.google.com/maps/dir/?${params.join("&")}`;
}

/** Waze por parada (o app não aceita várias): coordenada exata ou, sem ela, busca pelo endereço escrito. */
export function wazeStopUrl(point: NavPoint | null, addressText: string | null): string | null {
  if (point) return `https://waze.com/ul?ll=${pt(point)}&navigate=yes`;
  if (addressText) return `https://waze.com/ul?q=${encodeURIComponent(addressText)}&navigate=yes`;
  return null;
}
