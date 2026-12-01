"use client";

import { Check, Loader2, MapPin } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import type { CitySuggestion } from "@/core/delivery/city";
import { fetchCities } from "@/lib/city-client";

const DEBOUNCE_MS = 350;

/**
 * Campo "Cidade de atendimento" com BUSCA: o dono digita o nome, escolhe o município na lista e o mapa abre nele.
 * O texto sozinho não vale (não dá para saber onde fica): a cidade só conta quando foi escolhida na lista.
 */
export function CityPicker({
  value,
  onTextChange,
  onPick,
  confirmed,
  placeholder = "Digite a cidade, ex.: Manoel Ribas",
}: {
  value: string;
  onTextChange: (text: string) => void;
  onPick: (city: CitySuggestion) => void;
  /** Há uma cidade escolhida na lista (mostra o selo de confirmação). */
  confirmed: boolean;
  placeholder?: string;
}) {
  const listId = useId();
  const [results, setResults] = useState<CitySuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(-1);
  /* Só busca quando o dono DIGITOU (não ao escolher uma sugestão nem ao abrir a tela já preenchida). */
  const typed = useRef(false);

  useEffect(() => {
    const text = value.trim();
    if (!typed.current || text.length < 2) {
      setResults([]);
      setOpen(false);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const found = await fetchCities(text, controller.signal);
        setResults(found);
        setOpen(true);
        setActive(found.length > 0 ? 0 : -1);
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setResults([]);
        setError(err instanceof Error ? err.message : "Não foi possível buscar cidades agora.");
        setOpen(true);
      } finally {
        setLoading(false);
      }
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [value]);

  function choose(city: CitySuggestion) {
    typed.current = false;
    setOpen(false);
    setResults([]);
    onPick(city);
  }

  return (
    <div className="relative">
      <div className="relative">
        <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
        <input
          value={value}
          onChange={(e) => {
            typed.current = true;
            onTextChange(e.target.value);
          }}
          onKeyDown={(e) => {
            if (!open || results.length === 0) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((i) => (i + 1) % results.length);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((i) => (i - 1 + results.length) % results.length);
            } else if (e.key === "Enter" && active >= 0) {
              e.preventDefault();
              choose(results[active]);
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          autoComplete="off"
          maxLength={80}
          placeholder={placeholder}
          aria-label="Cidade de atendimento"
          className="h-11 w-full rounded-xl border border-slate-300 bg-white pl-9 pr-10 text-base text-slate-900 placeholder:text-slate-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
        />
        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Buscando" /> : confirmed ? <Check className="h-4 w-4 text-emerald-600" aria-label="Cidade confirmada" /> : null}
        </span>
      </div>

      {open ? (
        <ul id={listId} role="listbox" className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
          {results.map((city, index) => (
            <li key={city.id} role="option" aria-selected={index === active}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(city)}
                className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm ${index === active ? "bg-amber-50 text-slate-900" : "text-slate-700 hover:bg-slate-50"}`}
              >
                <MapPin className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                {city.label}
              </button>
            </li>
          ))}
          {results.length === 0 ? <li className="px-3 py-2 text-sm text-slate-500">{error ?? "Nenhuma cidade encontrada. Confira o nome."}</li> : null}
        </ul>
      ) : null}
      {!confirmed && value.trim().length >= 2 && !open && !loading ? <p className="mt-1 text-xs text-slate-500">Escolha a cidade na lista para o mapa abrir no lugar certo.</p> : null}
    </div>
  );
}
