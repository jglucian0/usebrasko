"use client";

import { ArrowDown, ArrowUp, ChevronDown, Map as MapIcon, Route } from "lucide-react";
import dynamic from "next/dynamic";
import { useMemo, useState } from "react";

import { googleMapsRouteUrl, type NavStop } from "@/core/courier/nav-urls";
import { estimateRoute, orderStopsNearestFirst, type Origin } from "@/core/courier/route";
import type { CourierOrderView } from "@/lib/courier-order";
import { cn } from "@/lib/utils";

const CourierRouteMap = dynamic(() => import("./courier-route-map"), {
  ssr: false,
  loading: () => <div className="h-72 animate-pulse rounded-2xl bg-white/5" />,
});

/**
 * Ordem das paradas: vizinho mais próximo a partir da loja, com a escolha manual do entregador por cima
 * (ids que ele reordenou ficam na ordem dele; os novos entram pela proximidade no fim).
 */
export function sortStops(orders: CourierOrderView[], manual: string[] | null, origin: Origin): CourierOrderView[] {
  const nearest = orderStopsNearestFirst(
    origin,
    orders.map((o) => ({ id: o.id, lat: o.lat, lon: o.lon, order: o })),
  ).map((s) => s.order);
  if (!manual) return nearest;
  const byId = new Map(nearest.map((o) => [o.id, o]));
  const kept = manual.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
  const keptIds = new Set(kept.map((o) => o.id));
  return [...kept, ...nearest.filter((o) => !keptIds.has(o.id))];
}

/** Mapa recolhível: só monta (e só gasta tiles) quando o entregador abre; fechado não atrapalha a rolagem da lista. */
function MapDropdown({ pins, origin }: { pins: { id: string; n: number; lat: number; lon: number; label: string }[]; origin: Origin }) {
  const [open, setOpen] = useState(false);
  if (pins.length === 0) return null;
  return (
    <div className="space-y-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex h-12 w-full items-center justify-between rounded-xl bg-white/10 px-3 text-sm font-bold"
      >
        <span className="flex items-center gap-2">
          <MapIcon className="h-4 w-4" /> {open ? "Esconder mapa da rota" : "Ver mapa da rota"}
        </span>
        <ChevronDown className={cn("h-4 w-4 transition", open && "rotate-180")} />
      </button>
      {open ? <CourierRouteMap stops={pins} origin={origin} /> : null}
    </div>
  );
}

export function RoutePanel({ stops, origin, onMove }: { stops: CourierOrderView[]; origin: Origin; onMove: (id: string, dir: -1 | 1) => void }) {
  const legs = useMemo(() => estimateRoute(origin, stops.map((o) => ({ id: o.id, lat: o.lat, lon: o.lon }))), [origin, stops]);
  // Parada sem coordenada entra no link com o endereço escrito (o Google resolve), na mesma posição da rota.
  const mapsUrl = useMemo(() => {
    const points = stops.flatMap((o): NavStop[] => (o.lat !== null && o.lon !== null ? [{ lat: o.lat, lon: o.lon }] : o.addressText ? [o.addressText] : []));
    return points.length === stops.length ? googleMapsRouteUrl(origin, points) : null;
  }, [origin, stops]);
  const total = legs.reduce((s, l) => s + (l.distanceKm ?? 0), 0);

  // O número do pino é a posição na rota inteira; parada sem coordenada não aparece no mapa (segue na lista).
  const pins = stops.flatMap((o, i) =>
    o.lat !== null && o.lon !== null ? [{ id: o.id, n: i + 1, lat: o.lat, lon: o.lon, label: `${i + 1}º • #${o.orderNumber} ${o.address?.neighborhood ?? ""}`.trim() }] : [],
  );

  if (stops.length === 0) return null;
  if (stops.length < 2) return <MapDropdown pins={pins} origin={origin} />;
  return (
    <section className="space-y-3 rounded-2xl border border-sky-400/40 bg-sky-500/10 p-4">
      <header className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-extrabold uppercase text-sky-200">
          <Route className="h-4 w-4" /> Rota da saída ({stops.length} paradas)
        </p>
        <span className="text-xs font-semibold text-white/70">≈ {total.toFixed(1).replace(".", ",")} km</span>
      </header>
      <MapDropdown pins={pins} origin={origin} />
      {pins.length < stops.length ? (
        <p className="rounded-lg bg-amber-400/10 p-2 text-xs font-semibold text-amber-100">
          {stops.length - pins.length === 1 ? "1 parada não tem localização" : `${stops.length - pins.length} paradas não têm localização`} no mapa: o número dela aparece só na lista e o endereço vai no link do Google Maps.
        </p>
      ) : null}
      <ol className="space-y-1.5">
        {stops.map((o, i) => {
          const leg = legs[i];
          return (
            <li key={o.id} className="flex items-center gap-2 rounded-xl bg-white/5 px-2.5 py-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sky-400 text-sm font-black text-[#071329]">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold">
                  #{o.orderNumber} {o.address?.neighborhood ?? o.address?.line}
                </p>
                <p className="text-xs text-white/60">
                  {leg.distanceKm !== null ? `${leg.distanceKm.toFixed(1).replace(".", ",")} km • ~${leg.etaMinutes} min (chega em ~${leg.cumulativeMinutes} min)` : "sem pino no mapa: siga o endereço (fica no fim da ordem automática)"}
                </p>
              </div>
              <button type="button" disabled={i === 0} onClick={() => onMove(o.id, -1)} aria-label="Subir parada" className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/10 disabled:opacity-30">
                <ArrowUp className="h-4 w-4" />
              </button>
              <button type="button" disabled={i === stops.length - 1} onClick={() => onMove(o.id, 1)} aria-label="Descer parada" className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/10 disabled:opacity-30">
                <ArrowDown className="h-4 w-4" />
              </button>
            </li>
          );
        })}
      </ol>
      {mapsUrl ? (
        <a href={mapsUrl} target="_blank" rel="noreferrer" className="flex h-12 items-center justify-center gap-2 rounded-xl bg-sky-500 text-sm font-bold text-white">
          <Route className="h-4 w-4" /> Abrir rota completa no Google Maps
        </a>
      ) : (
        <p className="text-xs text-white/60">Alguma parada está sem endereço: use o botão de rota de cada entrega.</p>
      )}
    </section>
  );
}
