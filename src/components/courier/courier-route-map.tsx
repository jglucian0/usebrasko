"use client";

import "leaflet/dist/leaflet.css";

import L, { type LatLngBoundsExpression } from "leaflet";
import { useEffect } from "react";
import { MapContainer, Marker, Polyline, Tooltip, useMap } from "react-leaflet";

import { MapViewToggle, SmartTileLayer, useMapView } from "@/components/maps/smart-tile-layer";

/** `n` = posição na rota inteira (o número do pino). */
export type MapStop = { id: string; n: number; lat: number; lon: number; label: string };

const stopIcon = (n: number) =>
  L.divIcon({
    className: "",
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    html: `<div style="width:34px;height:34px;border-radius:9999px;background:#38bdf8;color:#071329;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;font:900 16px system-ui,sans-serif">${n}</div>`,
  });

const storeIcon = L.divIcon({
  className: "",
  iconSize: [34, 34],
  iconAnchor: [17, 17],
  html: `<div style="width:34px;height:34px;border-radius:9999px;background:#F59E0B;color:#0A2540;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;font:900 15px system-ui,sans-serif">L</div>`,
});

/** Enquadra a loja e todas as paradas na tela. */
function FitAll({ bounds }: { bounds: LatLngBoundsExpression }) {
  const map = useMap();
  const key = JSON.stringify(bounds);
  useEffect(() => {
    map.fitBounds(JSON.parse(key) as LatLngBoundsExpression, { padding: [36, 36], maxZoom: 16 });
  }, [map, key]);
  return null;
}

/**
 * Mapa da saída: a loja (L), as paradas numeradas na ordem da rota e a linha ligando loja → 1 → 2 → ...
 * A linha é reta entre os pontos (mostra a sequência); o traçado pelas ruas abre no Google Maps.
 * Carregado só no cliente (dynamic import, ssr: false).
 */
export default function CourierRouteMap({ stops, origin }: { stops: MapStop[]; origin: { lat: number; lon: number } }) {
  const mapView = useMapView();
  const store: [number, number] = [origin.lat, origin.lon];
  const path: [number, number][] = [store, ...stops.map((s): [number, number] => [s.lat, s.lon])];

  return (
    <div className="relative h-72 overflow-hidden rounded-2xl border border-white/15">
      <MapContainer center={store} zoom={14} minZoom={11} maxZoom={19} scrollWheelZoom={false} className="h-full w-full">
        <SmartTileLayer view={mapView.view} onSatelliteUnavailable={mapView.onSatelliteUnavailable} />
        <Polyline positions={path} pathOptions={{ color: "#0ea5e9", weight: 4, dashArray: "8 8", opacity: 0.9 }} />
        <Marker position={store} icon={storeIcon}>
          <Tooltip>Loja</Tooltip>
        </Marker>
        {stops.map((s) => (
          <Marker key={s.id} position={[s.lat, s.lon]} icon={stopIcon(s.n)}>
            <Tooltip>{s.label}</Tooltip>
          </Marker>
        ))}
        <FitAll bounds={path} />
      </MapContainer>
      <MapViewToggle view={mapView.view} onChange={mapView.setView} notice={mapView.notice} />
    </div>
  );
}
