"use client";

import { Check, ChevronDown, Lock, Megaphone, Package, Truck, UtensilsCrossed } from "lucide-react";
import { useState } from "react";

import { LOCKED_MODULES, type LockedModule, type Notebook } from "@/core/onboarding/flow";
import type { WizardStepId } from "@/core/onboarding/wizard";
import { cn } from "@/lib/utils";

const MODULE_ICON: Record<LockedModule["id"], typeof Lock> = {
  team: Truck,
  marketing: Megaphone,
  dineIn: UtensilsCrossed,
  erpFinance: Package,
};

function ProgressRing({ percent, current, total }: { percent: number; current: number; total: number }) {
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  return (
    <div className="relative h-16 w-16 shrink-0" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Progresso da ativação">
      <svg viewBox="0 0 64 64" className="h-16 w-16 -rotate-90">
        <circle cx="32" cy="32" r={radius} fill="none" strokeWidth="6" className="stroke-slate-200" />
        <circle cx="32" cy="32" r={radius} fill="none" strokeWidth="6" strokeLinecap="round" className="stroke-amber-500 transition-all duration-500" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - percent / 100)} />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-sm font-extrabold">
        {current}/{total}
      </span>
    </div>
  );
}

function Checklist({ notebook, onSelect }: { notebook: Notebook; onSelect: (id: WizardStepId) => void }) {
  return (
    <ol className="space-y-1">
      {notebook.items.map((item) => (
        <li key={item.id}>
          <button
            type="button"
            onClick={() => onSelect(item.id)}
            aria-current={item.status === "current" ? "step" : undefined}
            className={cn("flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-sm transition", item.status === "current" ? "bg-amber-50 font-bold text-slate-900" : "text-slate-700 hover:bg-slate-50")}
          >
            <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold", item.status === "done" ? "bg-emerald-500 text-white" : item.status === "current" ? "bg-amber-500 text-slate-900" : "bg-slate-200 text-slate-500")}>
              {item.status === "done" ? <Check className="h-3.5 w-3.5" /> : item.number}
            </span>
            <span className={cn("min-w-0 flex-1", item.status === "done" && "text-slate-500")}>{item.title}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

/**
 * Caderno da assistente: progresso ao vivo, checklist clicável das 5 etapas e a prévia (com cadeado) do que será
 * liberado depois da ativação. No celular vira uma barra compacta no topo, que expande ao toque.
 */
export function OnboardingNotebook({ notebook, assistantName, onSelect }: { notebook: Notebook; assistantName: string; onSelect: (id: WizardStepId) => void }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      {/* Celular: barra compacta */}
      <div className="sticky top-16 z-20 -mx-4 border-b border-slate-200 bg-white/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6 lg:hidden">
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center gap-3 text-left">
          <ProgressRing percent={notebook.percent} current={notebook.current} total={notebook.total} />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-extrabold">Etapa {notebook.current} de {notebook.total}</span>
            <span className="block text-xs text-slate-500">Caderno da {assistantName}</span>
          </span>
          <ChevronDown className={cn("h-5 w-5 text-slate-400 transition", open && "rotate-180")} />
        </button>
        {open ? (
          <div className="pb-2 pt-2">
            <Checklist
              notebook={notebook}
              onSelect={(id) => {
                setOpen(false);
                onSelect(id);
              }}
            />
          </div>
        ) : null}
      </div>

      {/* Desktop: card fixo */}
      <aside aria-label={`Caderno da ${assistantName}`} className="hidden lg:sticky lg:top-24 lg:block lg:self-start">
        <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-4">
            <ProgressRing percent={notebook.percent} current={notebook.current} total={notebook.total} />
            <div className="min-w-0">
              <p className="text-sm font-extrabold">Etapa {notebook.current} de {notebook.total}</p>
              <p className="text-xs text-slate-500">{notebook.percent}% da loja pronta</p>
            </div>
          </div>
          <Checklist notebook={notebook} onSelect={onSelect} />
          <div className="border-t border-slate-100 pt-4">
            <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              <Lock className="h-3 w-3" /> Liberado após ativar sua loja
            </p>
            <ul className="space-y-2">
              {LOCKED_MODULES.map((m) => {
                const Icon = MODULE_ICON[m.id];
                return (
                  <li key={m.id} className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-2.5 opacity-70">
                    <Icon className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                    <span className="min-w-0">
                      <span className="block text-xs font-bold text-slate-600">{m.title}</span>
                      <span className="block text-[11px] leading-snug text-slate-500">{m.description}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </aside>
    </>
  );
}
