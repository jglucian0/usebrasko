"use client";

import { useEffect, useRef, type ReactNode } from "react";

import { cn } from "@/lib/utils";

export type TabItem<T extends string> = { id: T; label: string; icon?: ReactNode };

/** Abas do admin (separam análise de configuração). O conteúdo de cada aba é responsabilidade da tela. */
export function TabBar<T extends string>({
  tabs,
  value,
  onChange,
  label,
}: {
  tabs: readonly TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  label: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  /* No celular a barra rola: a aba aberta vem para o meio. No computador as abas quebram de linha. */
  useEffect(() => {
    const bar = ref.current;
    const active = bar?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!bar || !active) return;
    bar.scrollTo?.({ left: Math.max(0, active.offsetLeft - (bar.clientWidth - active.offsetWidth) / 2) });
  }, [value]);

  return (
    <div
      ref={ref}
      role="tablist"
      aria-label={label}
      className="relative flex w-fit max-w-full overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 [scrollbar-width:none] md:flex-wrap md:gap-y-1 md:overflow-visible"
    >
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={value === tab.id}
          onClick={() => onChange(tab.id)}
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-semibold transition",
            value === tab.id ? "bg-[#FF5A1F] text-white" : "text-slate-600 hover:text-slate-900",
          )}
        >
          {tab.icon}
          {tab.label}
        </button>
      ))}
    </div>
  );
}
