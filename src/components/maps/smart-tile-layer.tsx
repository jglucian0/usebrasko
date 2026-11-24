"use client";

import type { TileErrorEvent } from "leaflet";
import { Layers, Map as MapIcon, Satellite } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { TileLayer } from "react-leaflet";

import { FALLBACK_MS, fallbackActive, shouldFallbackOnErrors } from "@/core/maps/provider";

/* Mapa de ruas (padrão): OpenStreetMap. Troque por NEXT_PUBLIC_MAP_TILES_URL/ATTRIBUTION se mudar de provedor. */
const OSM_URL = process.env.NEXT_PUBLIC_MAP_TILES_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const OSM_ATTRIBUTION = process.env.NEXT_PUBLIC_MAP_TILES_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
const ESRI_ATTRIBUTION = 'Powered by <a href="https://www.esri.com">Esri</a> | Esri, Maxar, Earthstar Geographics, and the GIS User Community';

const FALLBACK_KEY = "pb_map_fallback_until";
const REPORT_EVERY = 25;

export type MapView = "streets" | "satellite";

function readFallbackUntil(): number | null {
  try {
    const raw = window.localStorage.getItem(FALLBACK_KEY);
    return raw ? Number(raw) : null;
  } catch {
    return null;
  }
}

function writeFallback(): void {
  try {
    window.localStorage.setItem(FALLBACK_KEY, String(Date.now() + FALLBACK_MS));
  } catch {
    /* sem armazenamento: só vale nesta tela */
  }
}

function reportTiles(tiles: number): void {
  if (tiles <= 0) return;
  void fetch("/api/maps/usage", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tiles }),
    keepalive: true,
  }).catch(() => undefined);
}

/**
 * Visão do mapa: ruas (OSM) por padrão; o botão do canto alterna para satélite. Se o satélite não puder ser usado
 * (sem chave, orçamento do mês esgotado, erros), volta para ruas e avisa por alguns segundos.
 */
export function useMapView() {
  const [view, setView] = useState<MapView>("streets");
  const [notice, setNotice] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const onSatelliteUnavailable = useCallback(() => {
    setView("streets");
    setNotice("Satélite indisponível agora. Mostrando o mapa de ruas.");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setNotice(null), 5000);
  }, []);

  return { view, setView, notice, onSatelliteUnavailable };
}

/** Botão discreto no canto do mapa (dentro do contêiner `relative` do mapa) para alternar ruas/satélite. */
export function MapViewToggle({ view, onChange, notice }: { view: MapView; onChange: (v: MapView) => void; notice?: string | null }) {
  const satellite = view === "satellite";
  return (
    <div className="absolute right-2 top-2 z-[1000] flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={() => onChange(satellite ? "streets" : "satellite")}
        aria-label={satellite ? "Mostrar mapa de ruas" : "Mostrar satélite"}
        className="flex h-8 items-center gap-1.5 rounded-lg bg-white/90 px-2 text-[11px] font-bold text-slate-800 shadow ring-1 ring-black/10 backdrop-blur hover:bg-white"
      >
        {satellite ? <MapIcon className="h-3.5 w-3.5" /> : <Satellite className="h-3.5 w-3.5" />}
        {satellite ? "Mapa" : "Satélite"}
      </button>
      {notice ? (
        <p role="status" className="flex max-w-[210px] items-start gap-1 rounded-lg bg-slate-900/85 px-2 py-1 text-[11px] font-semibold text-white shadow">
          <Layers className="mt-0.5 h-3 w-3 shrink-0" /> {notice}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Camada de tiles dos mapas. `streets` = OpenStreetMap, sem tocar no servidor. `satellite` = Esri World Imagery, só se o
 * servidor liberar (chave configurada e orçamento mensal sobrando); senão chama `onSatelliteUnavailable`. Em satélite,
 * 3+ erros de tile (cota esgotada, chave inválida) também voltam para ruas e lembram disso por 6 h (poupa chamadas).
 */
export function SmartTileLayer({ view, onSatelliteUnavailable, maxZoom = 19 }: { view: MapView; onSatelliteUnavailable: () => void; maxZoom?: number }) {
  const [esriUrl, setEsriUrl] = useState<string | null>(null);
  const loaded = useRef(0);
  const errors = useRef(0);
  const unreported = useRef(0);

  /* Ao pedir satélite: consulta o servidor (orçamento) uma vez e guarda a URL. */
  useEffect(() => {
    if (view !== "satellite" || esriUrl) return;
    if (fallbackActive(readFallbackUntil(), Date.now())) {
      onSatelliteUnavailable();
      return;
    }
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 3000);
    fetch("/api/maps/provider", { cache: "no-store", signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("provider"))))
      .then((data: { provider: string; tileUrl: string | null }) => {
        if (data.provider === "esri" && data.tileUrl) setEsriUrl(data.tileUrl);
        else onSatelliteUnavailable();
      })
      .catch(() => onSatelliteUnavailable())
      .finally(() => window.clearTimeout(timeout));
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [view, esriUrl, onSatelliteUnavailable]);

  /* Informa o consumo (lotes) ao sair do mapa ou da página. */
  useEffect(() => {
    const flush = () => {
      reportTiles(unreported.current);
      unreported.current = 0;
    };
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);

  if (view === "satellite" && esriUrl) {
    return (
      <TileLayer
        key="esri"
        url={esriUrl}
        attribution={ESRI_ATTRIBUTION}
        maxZoom={maxZoom}
        /* Referer enviado como origem: permite restringir a chave por domínio (o cardápio rápido remove o referrer da página). */
        referrerPolicy="strict-origin-when-cross-origin"
        eventHandlers={{
          tileload: () => {
            loaded.current += 1;
            unreported.current += 1;
            if (unreported.current >= REPORT_EVERY) {
              reportTiles(unreported.current);
              unreported.current = 0;
            }
          },
          tileerror: (_e: TileErrorEvent) => {
            errors.current += 1;
            if (shouldFallbackOnErrors({ errors: errors.current, loaded: loaded.current })) {
              writeFallback();
              setEsriUrl(null);
              onSatelliteUnavailable();
            }
          },
        }}
      />
    );
  }

  return (
    /* O OSM bloqueia (403) tiles sem Referer; páginas com <meta referrer="no-referrer"> o removem. */
    <TileLayer key="osm" url={OSM_URL} attribution={OSM_ATTRIBUTION} maxZoom={maxZoom} referrerPolicy="strict-origin-when-cross-origin" />
  );
}
