"use client";

import { Check, ChevronDown, Search } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import { cn } from "@/lib/utils";

export type SearchableOption = {
  value: string;
  label: string;
  /** Título do grupo em que a opção aparece (ex.: "Insumos"). */
  group: string;
  disabled?: boolean;
  /** Texto pequeno ao lado do nome (ex.: "sem ficha ainda"). */
  hint?: string;
};

const normalize = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Lista suspensa com barra de busca (sem acento/caixa, todas as palavras precisam aparecer). */
export function SearchableSelect({
  value,
  options,
  onChange,
  placeholder,
  ariaLabel,
  className,
}: {
  value: string;
  options: SearchableOption[];
  onChange: (value: string) => void;
  placeholder: string;
  ariaLabel: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  const selected = options.find((o) => o.value === value);

  const grouped = useMemo(() => {
    const words = normalize(query).split(/\s+/).filter(Boolean);
    const map = new Map<string, SearchableOption[]>();
    for (const o of options) {
      const text = normalize(o.label);
      if (!words.every((w) => text.includes(w))) continue;
      map.set(o.group, [...(map.get(o.group) ?? []), o]);
    }
    return [...map];
  }, [options, query]);

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
    };
  }, [open]);

  function close() {
    setOpen(false);
    setQuery("");
  }

  function choose(o: SearchableOption) {
    if (o.disabled) return;
    onChange(o.value);
    close();
  }

  return (
    <div ref={rootRef} className={cn("relative", className)}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => (open ? close() : setOpen(true))}
        className="flex h-10 w-full items-center justify-between gap-2 rounded-xl border border-slate-300 bg-white px-3 text-left text-sm text-slate-900 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
      >
        <span className={cn("min-w-0 truncate", !selected && "text-slate-400")}>{selected ? selected.label : placeholder}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
      </button>

      {open ? (
        <div className="absolute left-0 right-0 top-full z-30 mt-1 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
          <div className="flex items-center gap-2 border-b border-slate-100 px-3">
            <Search className="h-4 w-4 shrink-0 text-slate-400" />
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") close();
                if (e.key === "Enter") {
                  e.preventDefault();
                  const first = grouped.flatMap(([, list]) => list).find((o) => !o.disabled);
                  if (first) choose(first);
                }
              }}
              placeholder="Buscar insumo ou produto…"
              aria-label="Buscar"
              className="h-10 w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
          </div>
          <ul id={listId} role="listbox" className="max-h-64 overflow-y-auto py-1">
            {grouped.map(([group, list]) => (
              <li key={group} role="presentation">
                <p className="px-3 pb-0.5 pt-2 text-[11px] font-bold uppercase tracking-wide text-slate-400">{group}</p>
                <ul role="presentation">
                  {list.map((o) => (
                    <li key={o.value} role="option" aria-selected={o.value === value} aria-disabled={o.disabled}>
                      <button
                        type="button"
                        disabled={o.disabled}
                        onClick={() => choose(o)}
                        className={cn(
                          "flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm",
                          o.disabled ? "cursor-not-allowed text-slate-400" : "text-slate-800 hover:bg-amber-50",
                          o.value === value && "bg-amber-100 font-semibold",
                        )}
                      >
                        <span className="min-w-0 truncate">
                          {o.label}
                          {o.hint ? <span className="ml-1 text-xs font-normal text-slate-400">— {o.hint}</span> : null}
                        </span>
                        {o.value === value ? <Check className="h-4 w-4 shrink-0 text-amber-600" /> : null}
                      </button>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
            {grouped.length === 0 ? <li className="px-3 py-4 text-center text-sm text-slate-500">Nada encontrado para &quot;{query}&quot;.</li> : null}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
