"use client";

import "leaflet/dist/leaflet.css";

import type { Map as LeafletMap } from "leaflet";
import { MapPin } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { MapContainer, useMap, useMapEvents } from "react-leaflet";

import { MapViewToggle, SmartTileLayer, useMapView } from "@/components/maps/smart-tile-layer";
import { UNCONFIGURED_DELIVERY_AREA, type DeliveryArea } from "@/core/delivery/area";
import { calculateDeliveryQuote } from "@/core/delivery/quote";
import { formatCents } from "@/lib/utils";

/** Leva o mapa para o novo ponto quando quem usa troca o endereço/cidade (o MapContainer só lê o centro inicial). */
function Recenter({ lat, lon }: { lat: number; lon: number }) {
  const map = useMap();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    map.setView([lat, lon], Math.max(map.getZoom(), 16));
  }, [lat, lon, map]);
  return null;
}

function CenterWatcher({ onCenter }: { onCenter: (lat: number, lon: number) => void }) {
  useMapEvents({
    moveend: (e) => {
      const c = e.target.getCenter();
      onCenter(c.lat, c.lng);
    },
  });
  return null;
}

/**
 * Mini-mapa com pino fixo no centro: o cliente arrasta o mapa até o pino ficar em frente ao imóvel.
 * Carregado só no cliente (dynamic import, ssr: false).
 */
export default function AddressMap({
  lat,
  lon,
  city,
  onConfirm,
  onCancel,
  storeMode = false,
  heightClass = "h-64",
  area = UNCONFIGURED_DELIVERY_AREA,
}: {
  /** Área de entrega da loja para a prévia do frete (sem ela, nada é entregável). */
  area?: DeliveryArea;
  lat: number;
  lon: number;
  city: string;
  onConfirm: (lat: number, lon: number) => void;
  onCancel: () => void;
  /** Marcar a localização da loja (config): sem prévia de frete e com os textos da loja. */
  storeMode?: boolean;
  /** Altura do mapa (classe Tailwind); a ativação guiada usa um mapa mais amplo. */
  heightClass?: string;
}) {
  const mapView = useMapView();
  const mapRef = useRef<LeafletMap | null>(null);
  const [center, setCenter] = useState({ lat, lon });
  const quote = calculateDeliveryQuote(center.lat, center.lon, city, area);

  function confirm() {
    const c = mapRef.current?.getCenter();
    if (!c) return;
    onConfirm(c.lat, c.lng);
  }

  return (
    <div className="space-y-3">
      <div className={`relative ${heightClass} overflow-hidden rounded-xl border border-slate-200 bg-slate-100`}>
        <MapContainer
          ref={mapRef}
          center={[lat, lon]}
          zoom={17}
          minZoom={13}
          maxZoom={19}
          scrollWheelZoom
          className="h-full w-full"
        >
          <SmartTileLayer view={mapView.view} onSatelliteUnavailable={mapView.onSatelliteUnavailable} />
          <Recenter lat={lat} lon={lon} />
          <CenterWatcher onCenter={(la, lo) => setCenter({ lat: la, lon: lo })} />
        </MapContainer>
        <MapViewToggle view={mapView.view} onChange={mapView.setView} notice={mapView.notice} />

        {/* Pino fixo: a ponta fica exatamente no centro do mapa. */}
        <div className="pointer-events-none absolute left-1/2 top-1/2 z-[500] -translate-x-1/2 -translate-y-full">
          <div className="relative mb-1 whitespace-nowrap rounded-lg bg-[#0A2540] px-2.5 py-1.5 text-xs font-semibold text-white shadow-lg">
            {storeMode ? "Esta é a loja? Ajuste o ponto" : "Você está aqui? Ajuste a localização"}
            <span className="absolute left-1/2 top-full h-2 w-2 -translate-x-1/2 -translate-y-1 rotate-45 bg-[#0A2540]" />
          </div>
          <MapPin
            className="mx-auto h-9 w-9 fill-[#F59E0B] text-[#0A2540] drop-shadow"
            strokeWidth={1.75}
          />
        </div>
      </div>

      {storeMode ? (
        <p className="text-xs text-slate-600">Arraste o mapa até o pino ficar exatamente sobre a entrada da loja.</p>
      ) : quote.deliverable ? (
        <p className="text-xs text-slate-600">
          Entrega neste ponto: <strong>{formatCents(quote.feeCents)}</strong> • {quote.distanceKm.toFixed(1)} km
        </p>
      ) : (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
          {quote.message}
        </p>
      )}

      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="h-12 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
        >
          Cancelar
        </button>
        <button
          type="button"
          onClick={confirm}
          disabled={!storeMode && !quote.deliverable}
          className="h-12 rounded-xl bg-[#F59E0B] text-sm font-bold text-[#0A2540] transition hover:brightness-95 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
        >
          {storeMode ? "Confirmar ponto da loja" : "Confirmar localização"}
        </button>
      </div>
    </div>
  );
}
