"use client";

/**
 * Réplica do app do entregador com a montagem da rota. A ordem das paradas, a distância e o tempo saem das MESMAS
 * funções do app (`core/courier/route.ts`); os endereços e o mapa são desenhados e fictícios.
 */
import { ArrowDown, ArrowUp, LogOut, MessageCircle, Navigation, Phone, Route, RotateCcw, ScanLine } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { estimateRoute, moveStop, orderStopsNearestFirst, stopBadge } from "@/core/courier/route";
import { DEMO_COURIER } from "@/data/marketing-demo";

const STEP_MS = 650;
/* O desenho é 100 x 62; cada unidade vale uns metros, para as distâncias parecerem de bairro. */
const toPoint = (p: { x: number; y: number }) => ({ lat: -23.4 - p.y * 0.0004, lon: -51.9 + p.x * 0.0004 });
const ORIGIN = toPoint(DEMO_COURIER.store);
const STOPS = DEMO_COURIER.stops.map((s) => ({ ...s, id: String(s.number), ...toPoint(s) }));
const NEAREST = orderStopsNearestFirst(ORIGIN, STOPS).map((s) => s.id);
const km = (value: number) => value.toFixed(1).replace(".", ",");

export function CourierDemo() {
  const [order, setOrder] = useState(NEAREST);
  /* Quantas paradas já entraram na rota: começa pronta (funciona sem JavaScript) e é remontada quando aparece. */
  const [planned, setPlanned] = useState(NEAREST.length);
  const root = useRef<HTMLDivElement>(null);

  function replay() {
    setOrder(NEAREST);
    setPlanned(window.matchMedia("(prefers-reduced-motion: reduce)").matches ? NEAREST.length : 0);
  }

  useEffect(() => {
    const node = root.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        replay();
      },
      { threshold: 0.4 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (planned >= NEAREST.length) return;
    const timer = window.setTimeout(() => setPlanned((n) => n + 1), STEP_MS);
    return () => window.clearTimeout(timer);
  }, [planned]);

  const stops = order.map((id) => STOPS.find((s) => s.id === id)!);
  const legs = estimateRoute(ORIGIN, stops);
  const total = legs.slice(0, planned).reduce((sum, leg) => sum + (leg.distanceKm ?? 0), 0);
  const path = [DEMO_COURIER.store, ...stops.slice(0, planned)].map((p) => `${p.x},${p.y}`).join(" ");
  const next = stops[0];

  return (
    <div ref={root} className="mx-auto w-full max-w-sm space-y-2 rounded-2xl bg-[#0C0E11] p-3 text-white">
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 text-[11px] leading-tight">
          <span className="block font-extrabold">Olá, {DEMO_COURIER.name}</span>
          <span className="text-white/60">6 entregas hoje</span>
        </p>
        <span className="flex items-center gap-1.5 rounded-full border border-emerald-400/70 bg-emerald-500/10 py-1 pl-2.5 pr-1 text-[10px] font-bold text-emerald-200">
          Online <i aria-hidden className="relative h-4 w-7 rounded-full bg-emerald-500 after:absolute after:right-0.5 after:top-0.5 after:size-3 after:rounded-full after:bg-white" />
        </span>
        <ScanLine aria-label="Bipar comanda" className="size-7 rounded-full border border-white/10 bg-white/5 p-1.5" />
        <LogOut aria-hidden className="size-7 rounded-full border border-white/10 bg-white/5 p-1.5" />
      </div>
      <p className="grid grid-cols-3 gap-1 rounded-lg border border-white/10 bg-[#171A1F] p-1 text-center text-[10px] font-bold text-white/70">
        <span className="rounded-md bg-[#FF5A1F] py-1.5 text-white">Minhas ({STOPS.length})</span>
        <span className="py-1.5">Livres (2)</span>
        <span className="py-1.5">Financeiro</span>
      </p>

      <div className="space-y-2 rounded-xl border border-sky-400/40 bg-sky-500/10 p-2.5">
        <p className="flex items-center justify-between gap-2 text-[11px] font-extrabold uppercase text-sky-200">
          <span className="flex items-center gap-1.5">
            <Route aria-hidden className="size-3.5" /> Rota da saída ({STOPS.length} paradas)
          </span>
          <span className="font-semibold normal-case text-white/70">≈ {km(total)} km</span>
        </p>
        <svg viewBox="0 0 100 62" role="img" aria-label="Mapa fictício com a loja e as paradas na ordem da rota" className="block w-full rounded-lg bg-[#e8e4da]">
          <path d="M0 47C25 42 42 55 66 50S92 40 100 43V62H0Z" fill="#cfe3c8" />
          <path d="M-2 12L102 20" stroke="#fde3a7" strokeWidth="3.2" />
          <g stroke="#fff" strokeWidth="1.8">
            <path d="M0 31H100M0 43L100 36M0 55L100 58M0 4H100" />
            <path d="M13 0L19 62M34 0V62M55 0L50 62M73 0V62M90 0L95 62" />
          </g>
          <polyline points={path} fill="none" stroke="#0ea5e9" strokeWidth="1.3" strokeDasharray="2.4 1.8" strokeLinecap="round" strokeLinejoin="round" />
          {stops.map((s, i) => (
            <g key={s.id} transform={`translate(${s.x} ${s.y})`}>
              <circle r="4.4" fill={i < planned ? "#38bdf8" : "#94a3b8"} stroke="#fff" strokeWidth="1" />
              <text y="1.7" textAnchor="middle" fontSize="4.8" fontWeight="900" fill="#0C0E11">
                {i < planned ? i + 1 : "?"}
              </text>
            </g>
          ))}
          <g transform={`translate(${DEMO_COURIER.store.x} ${DEMO_COURIER.store.y})`}>
            <circle r="4.4" fill="#FF5A1F" stroke="#fff" strokeWidth="1" />
            <text y="1.7" textAnchor="middle" fontSize="4.8" fontWeight="900" fill="#fff">
              L
            </text>
          </g>
        </svg>
        <p className="flex h-9 items-center justify-center gap-1.5 rounded-lg bg-sky-500 text-[11px] font-extrabold">
          <Route aria-hidden className="size-3.5" /> Traçar Rota Completa ({STOPS.length} paradas)
        </p>
        <ol aria-live="polite" className="space-y-1">
          {stops.map((s, i) => {
            const leg = legs[i];
            const ready = i < planned;
            return (
              <li key={s.id} className={`flex items-center gap-2 rounded-lg bg-white/5 px-2 py-1.5 transition-opacity ${ready ? "" : "opacity-40"}`}>
                <span className="grid size-5 shrink-0 place-items-center rounded-full bg-sky-400 text-[10px] font-black text-[#0C0E11]">{ready ? i + 1 : "?"}</span>
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block truncate text-[11px] font-bold">
                    #{s.number} {s.neighborhood}
                  </span>
                  <span className="text-[9px] text-white/60">{ready ? `${km(leg.distanceKm ?? 0)} km • ~${leg.etaMinutes} min (chega em ~${leg.cumulativeMinutes} min)` : "montando a rota..."}</span>
                </span>
                <button type="button" aria-label={`Subir parada ${s.number}`} disabled={i === 0} onClick={() => setOrder(moveStop(order, s.id, -1))} className="grid size-7 place-items-center rounded-md text-white/70 hover:bg-white/10 disabled:opacity-25">
                  <ArrowUp aria-hidden className="size-3.5" />
                </button>
                <button type="button" aria-label={`Descer parada ${s.number}`} disabled={i === stops.length - 1} onClick={() => setOrder(moveStop(order, s.id, 1))} className="grid size-7 place-items-center rounded-md text-white/70 hover:bg-white/10 disabled:opacity-25">
                  <ArrowDown aria-hidden className="size-3.5" />
                </button>
              </li>
            );
          })}
        </ol>
        <button type="button" onClick={replay} className="flex min-h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-white/15 text-[11px] font-bold hover:bg-white/10">
          <RotateCcw aria-hidden className="size-3.5" /> Montar a rota de novo
        </button>
      </div>

      <div className="space-y-2 rounded-xl border border-white/10 bg-[#171A1F] p-2.5">
        <p className="flex items-center gap-2 text-sm font-black">
          #{next.number} <span className="rounded-full bg-white/10 px-2 py-0.5 text-[9px] font-bold text-white/80">{stopBadge(1)}</span>
        </p>
        <p className="text-[12px] font-bold leading-snug">
          {next.address}
          <span className="block text-[10px] font-semibold text-white/60">{next.neighborhood}</span>
        </p>
        <p className="flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#FF5A1F] text-[11px] font-extrabold">
          <Navigation aria-hidden className="size-3.5" /> Ir para o endereço
        </p>
        <div className="flex items-center gap-1.5 border-t border-white/10 pt-2 text-[11px] font-bold">
          <span className="min-w-0 flex-1 truncate">{next.customer}</span>
          <Phone aria-hidden className="size-7 rounded-lg bg-white/10 p-1.5" />
          <MessageCircle aria-hidden className="size-7 rounded-lg bg-white/10 p-1.5" />
        </div>
        <p className="rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-bold text-emerald-200">{next.charge}</p>
        <p className="rounded-full bg-white/10 py-2.5 text-center text-[11px] font-extrabold">Deslize para finalizar entrega »</p>
      </div>
    </div>
  );
}
