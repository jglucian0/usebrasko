"use client";

import { Calculator, MapPin, Plus, Route, Trash2 } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useMemo, useState } from "react";

import { saveDeliveryRules } from "@/actions/admin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { parseKmInput, simulateFreight } from "@/core/delivery/freight-simulator";
import type { DeliveryRules } from "@/core/store/delivery-rules";
import { formatCents } from "@/lib/utils";

import { FormField } from "./form-field";
import { centsToReais, reaisToCents } from "./money";
import { PageHeader } from "./page-header";
import { isFormDirty, StickySaveBar } from "./sticky-save-bar";
import { Toast, type ToastState } from "./toast";
import { useRunAction } from "./use-run-action";

const AddressMap = dynamic(() => import("@/components/storefront/address-map"), {
  ssr: false,
  loading: () => <div className="h-64 animate-pulse rounded-xl bg-slate-100" />,
});

const inputCls = "border-slate-300 bg-white text-slate-900";
/** Abertura do mapa quando a busca da cidade falha: centro do país (nunca o ponto de outra loja). */
const NEUTRAL_POINT = { lat: -15.7801, lon: -47.9292 };

type BandDraft = { maxKm: string; fee: string };

function parseKm(value: string): number | null {
  const n = Number(value.trim().replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function fmtKm(km: number): string {
  return String(km).replace(".", ",");
}

export function DeliveryRulesForm({ rules }: { rules: DeliveryRules }) {
  const { run, isPending, error, setError } = useRunAction();
  const [toast, setToast] = useState<ToastState>(null);
  const dismiss = useCallback(() => setToast(null), []);

  const saved = {
    restrictToCity: rules.restrictToCity,
    city: rules.city,
    radius: fmtKm(rules.maxRadiusKm),
    baseAddress: rules.baseAddress,
    baseLat: rules.baseLatitude ?? null,
    baseLon: rules.baseLongitude ?? null,
    bands: rules.bands.map((b) => ({ maxKm: fmtKm(b.maxKm), fee: centsToReais(b.feeCents) })),
  };
  const [restrictToCity, setRestrictToCity] = useState(saved.restrictToCity);
  const [city, setCity] = useState(saved.city);
  const [radius, setRadius] = useState(saved.radius);
  const baseAddress = saved.baseAddress;
  const [basePoint, setBasePoint] = useState<{ lat: number; lon: number } | null>(saved.baseLat !== null && saved.baseLon !== null ? { lat: saved.baseLat, lon: saved.baseLon } : null);
  const [picking, setPicking] = useState(false);
  /* Onde o mapa abre quando a loja ainda não tem ponto: o endereço digitado, dentro da cidade (ou o centro da cidade). */
  const [mapStart, setMapStart] = useState<{ lat: number; lon: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [locateNote, setLocateNote] = useState<string | null>(null);

  async function locate(): Promise<{ lat: number; lon: number } | null> {
    setLocating(true);
    setLocateNote(null);
    try {
      const res = await fetch(`/api/admin/locate?address=${encodeURIComponent(baseAddress)}&city=${encodeURIComponent(city)}`, { cache: "no-store" });
      const data = (await res.json().catch(() => ({}))) as { place?: { lat: number; lon: number; precision: "ADDRESS" | "CITY" } | null; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Não foi possível localizar agora.");
      if (!data.place) {
        setLocateNote("Não encontrei essa cidade. Confira o nome do município.");
        return null;
      }
      setLocateNote(data.place.precision === "ADDRESS" ? "Endereço encontrado na cidade. Ajuste o pino se precisar." : "Não achei esse endereço na cidade: o mapa abriu no centro dela. Arraste até a loja.");
      const point = { lat: data.place.lat, lon: data.place.lon };
      setMapStart(point);
      return point;
    } catch (e) {
      setLocateNote(e instanceof Error ? e.message : "Não foi possível localizar agora.");
      return null;
    } finally {
      setLocating(false);
    }
  }

  async function openMap() {
    if (!basePoint) await locate();
    setPicking(true);
  }
  const [bands, setBands] = useState<BandDraft[]>(saved.bands);
  const isDirty = isFormDirty({ restrictToCity, city, radius, baseAddress, baseLat: basePoint?.lat ?? null, baseLon: basePoint?.lon ?? null, bands }, saved);

  /* Simulador: usa as faixas e o raio como estão na tela (mesmo sem salvar), para testar antes de publicar. */
  const [simKm, setSimKm] = useState("");
  const simulation = useMemo(() => {
    const maxRadiusKm = parseKmInput(radius);
    if (maxRadiusKm === null) return null;
    const draftBands = bands
      .flatMap((b) => {
        const maxKm = parseKmInput(b.maxKm);
        const feeCents = reaisToCents(b.fee);
        return maxKm === null || feeCents === null ? [] : [{ maxKm, feeCents }];
      })
      .sort((a, b) => a.maxKm - b.maxKm);
    return simulateFreight({ maxRadiusKm, bands: draftBands }, parseKmInput(simKm));
  }, [radius, bands, simKm]);

  function discard() {
    setError(null);
    setRestrictToCity(saved.restrictToCity);
    setCity(saved.city);
    setRadius(saved.radius);
    setBands(saved.bands);
  }

  function updateBand(i: number, patch: Partial<BandDraft>) {
    setBands((prev) => prev.map((b, idx) => (idx === i ? { ...b, ...patch } : b)));
  }

  /** "0 a 6.0 km" / "6.01 a 8.5 km": o início é o fim da faixa anterior (+0,01). */
  function rangeLabel(i: number): string {
    const to = parseKm(bands[i].maxKm);
    const prev = i === 0 ? null : parseKm(bands[i - 1].maxKm);
    const from = i === 0 ? "0" : prev === null ? "?" : (prev + 0.01).toFixed(2);
    return `${from} a ${to === null ? "?" : Number.isInteger(to) ? to.toFixed(1) : String(to)} km`;
  }

  function handleSave() {
    const maxRadiusKm = parseKm(radius);
    if (maxRadiusKm === null) {
      setError("Raio máximo inválido (ex: 11,0).");
      return;
    }
    const parsedBands: { maxKm: number; feeCents: number }[] = [];
    for (const [i, b] of bands.entries()) {
      const maxKm = parseKm(b.maxKm);
      const feeCents = reaisToCents(b.fee);
      if (maxKm === null || feeCents === null) {
        setError(`Faixa ${i + 1}: informe distância e valor válidos.`);
        return;
      }
      parsedBands.push({ maxKm, feeCents });
    }

    run(
      () => saveDeliveryRules({ restrictToCity, city, maxRadiusKm, baseAddress, baseLatitude: basePoint?.lat ?? null, baseLongitude: basePoint?.lon ?? null, bands: parsedBands }),
      () => setToast({ kind: "success", message: "Regras de entrega salvas." }),
    );
  }

  return (
    <div className="space-y-6 pb-24">
      <Toast toast={toast} onDismiss={dismiss} />
      <PageHeader
        title="Áreas e Frete"
        description="Cobertura e frete calculados pela distância a partir do endereço base da loja."
      />

      <div className="grid items-start gap-6 lg:grid-cols-12">
        <section className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm lg:col-span-5">
          <h2 className="flex items-center gap-2 font-bold text-slate-900">
            <MapPin className="h-5 w-5 text-slate-400" /> Área de cobertura
          </h2>

          <div className="flex items-center justify-between gap-4 rounded-xl bg-slate-50 p-3">
            <div>
              <p className="text-sm font-semibold text-slate-900">Somente {city || "o município"}</p>
              <p className="text-xs text-slate-500">Recusa endereços fora do município, mesmo dentro do raio.</p>
            </div>
            <Switch aria-label="Restringir ao município" checked={restrictToCity} onCheckedChange={setRestrictToCity} />
          </div>

          <div className="grid items-start gap-4">
            <FormField label="Município">
              <Input className={inputCls} value={city} onChange={(e) => setCity(e.target.value)} maxLength={80} />
            </FormField>
            <FormField label="Raio máximo" suffix="km" hint="Distância máxima da loja. Ex.: 11,0">
              <Input
                className={inputCls}
                value={radius}
                onChange={(e) => setRadius(e.target.value)}
                inputMode="decimal"
                placeholder="11,0"
              />
            </FormField>
            <div className="rounded-xl bg-slate-50 p-3 text-sm">
              <p className="font-semibold text-slate-900">Endereço da loja</p>
              <p className="text-slate-600">{baseAddress || "Ainda não cadastrado."}</p>
              <a href="/admin/config?aba=loja" className="text-xs font-semibold text-slate-700 underline">
                Alterar em Configurações → Loja & horários
              </a>
            </div>
            <div className="space-y-2 rounded-xl bg-slate-50 p-3">
              <p className="text-sm font-semibold text-slate-900">Ponto exato da loja no mapa</p>
              <p className="text-xs text-slate-500">
                {basePoint ? `Marcado: ${basePoint.lat.toFixed(5)}, ${basePoint.lon.toFixed(5)}. É daqui que o app do entregador parte a rota.` : "Ainda não marcado: o app do entregador usa um ponto aproximado. Marque a entrada da loja para a rota sair do lugar certo."}
              </p>
              {picking ? (
                <AddressMap
                  storeMode
                  lat={mapStart?.lat ?? basePoint?.lat ?? NEUTRAL_POINT.lat}
                  lon={mapStart?.lon ?? basePoint?.lon ?? NEUTRAL_POINT.lon}
                  city={city}
                  onConfirm={(lat, lon) => {
                    setBasePoint({ lat, lon });
                    setPicking(false);
                  }}
                  onCancel={() => setPicking(false)}
                />
              ) : (
                <Button type="button" variant="outline" onClick={() => void openMap()} disabled={locating} className="border-slate-300 bg-white text-slate-900">
                  <MapPin className="mr-1.5 h-4 w-4" /> {locating ? "Localizando…" : basePoint ? "Ajustar no mapa" : "Marcar no mapa"}
                </Button>
              )}
              {picking ? (
                <Button type="button" variant="outline" size="sm" onClick={() => void locate()} disabled={locating} className="border-slate-300 bg-white text-slate-900">
                  {locating ? "Localizando…" : "Buscar este endereço no mapa"}
                </Button>
              ) : null}
              {locateNote ? <p className="text-xs text-slate-600">{locateNote}</p> : null}
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200/80 bg-white shadow-sm lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200/80 p-5">
            <div>
              <h2 className="flex items-center gap-2 font-bold text-slate-900">
                <Route className="h-5 w-5 text-slate-400" /> Faixas de frete
              </h2>
              <p className="mt-1 text-xs text-slate-500">Cada faixa começa onde a anterior termina. Defina o limite (km) e o valor.</p>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="border-slate-300 text-slate-700"
              disabled={bands.length >= 10}
              onClick={() => setBands((prev) => [...prev, { maxKm: "", fee: "" }])}
            >
              <Plus className="h-4 w-4" /> Adicionar faixa
            </Button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-2.5 font-semibold">Faixa</th>
                  <th className="px-2 py-2.5 font-semibold">Até (km)</th>
                  <th className="px-2 py-2.5 font-semibold">Valor (R$)</th>
                  <th className="px-5 py-2.5 text-right font-semibold">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bands.map((band, i) => (
                  <tr key={i}>
                    <td className="whitespace-nowrap px-5 py-3 font-semibold text-slate-700">{rangeLabel(i)}</td>
                    <td className="px-2 py-3">
                      <div className="relative w-32">
                        <Input
                          className={inputCls + " h-10 pr-10"}
                          value={band.maxKm}
                          onChange={(e) => updateBand(i, { maxKm: e.target.value })}
                          inputMode="decimal"
                          aria-label={`Até quantos km (faixa ${i + 1})`}
                          placeholder="Até"
                        />
                        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm font-medium text-slate-400">km</span>
                      </div>
                    </td>
                    <td className="px-2 py-3">
                      <div className="relative w-36">
                        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm font-medium text-slate-400">R$</span>
                        <Input
                          className={inputCls + " h-10 pl-10"}
                          value={band.fee}
                          onChange={(e) => updateBand(i, { fee: e.target.value })}
                          inputMode="decimal"
                          aria-label={`Valor do frete (faixa ${i + 1})`}
                          placeholder="0,00"
                        />
                      </div>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-red-600"
                        aria-label={`Remover faixa ${i + 1}`}
                        disabled={bands.length <= 1}
                        onClick={() => setBands((prev) => prev.filter((_, idx) => idx !== i))}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm lg:col-span-12">
          <h2 className="flex items-center gap-2 font-bold text-slate-900">
            <Calculator className="h-5 w-5 text-slate-400" /> Simulador de frete
          </h2>
          <p className="text-xs text-slate-500">Digite a distância da loja ao cliente para ver quanto seria cobrado, com as faixas acima (mesmo as ainda não salvas).</p>
          <div className="flex flex-wrap items-start gap-4">
            <div className="w-full max-w-48">
              <FormField label="Distância" suffix="km">
                <Input className={inputCls} value={simKm} onChange={(e) => setSimKm(e.target.value)} inputMode="decimal" placeholder="4,5" aria-label="Distância para simular" />
              </FormField>
            </div>
            <div aria-live="polite" className="min-w-0 flex-1 pt-6 text-sm">
              {simKm.trim() === "" ? (
                <p className="text-slate-500">Aguardando a distância.</p>
              ) : simulation === null ? (
                <p className="text-slate-500">Informe um raio máximo válido.</p>
              ) : simulation.ok ? (
                <p className="font-semibold text-emerald-700">
                  Frete de {formatCents(simulation.feeCents)}{" "}
                  <span className="font-normal text-slate-500">(faixa {simulation.bandIndex + 1}, até {fmtKm(simulation.maxKm)} km)</span>
                </p>
              ) : (
                <p className="font-semibold text-rose-700">{simulation.message}</p>
              )}
            </div>
          </div>
        </section>
      </div>

      <StickySaveBar isDirty={isDirty} isPending={isPending} error={error} onDiscard={discard} onSave={handleSave} />
    </div>
  );
}
