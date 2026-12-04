"use client";

import type { KeyboardEvent, ReactNode } from "react";

/** Lista de abas acessível: setas, Home e End trocam de aba. Os painéis usam `tabPanelProps` com o mesmo `base`. */
export function TabList({ base, label, count, active, onSelect, className, tabClassName, children }: { base: string; label: string; count: number; active: number; onSelect: (index: number) => void; className: string; tabClassName: (selected: boolean) => string; children: (index: number) => ReactNode }) {
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const next = { ArrowRight: (active + 1) % count, ArrowLeft: (active - 1 + count) % count, Home: 0, End: count - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    onSelect(next);
    document.getElementById(`${base}-tab-${next}`)?.focus();
  }
  return (
    <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className={className}>
      {Array.from({ length: count }, (_, i) => (
        <button key={i} type="button" role="tab" id={`${base}-tab-${i}`} aria-selected={i === active} aria-controls={`${base}-panel-${i}`} tabIndex={i === active ? 0 : -1} onClick={() => onSelect(i)} className={tabClassName(i === active)}>
          {children(i)}
        </button>
      ))}
    </div>
  );
}

export const tabPanelProps = (base: string, index: number, active: number) => ({ role: "tabpanel", id: `${base}-panel-${index}`, "aria-labelledby": `${base}-tab-${index}`, hidden: index !== active }) as const;
