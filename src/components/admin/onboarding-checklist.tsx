"use client";

import { CheckCircle2, ChevronDown, ChevronUp, Circle } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import type { OnboardingProgress } from "@/core/onboarding/progress";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "pb_onboarding_min";

/** "Loja pronta para vender": some sozinho quando os 5 passos estão concluídos; pode ser minimizado (preferência do aparelho). */
export function OnboardingChecklist({ progress }: { progress: OnboardingProgress }) {
  const [minimized, setMinimized] = useState(false);

  useEffect(() => {
    try {
      setMinimized(window.localStorage.getItem(STORAGE_KEY) === "1");
    } catch {
      /* preferência é só conveniência */
    }
  }, []);

  function toggle() {
    const next = !minimized;
    setMinimized(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
    } catch {
      /* idem */
    }
  }

  if (progress.complete) return null;
  const pct = Math.round((progress.doneCount / progress.total) * 100);

  return (
    <section aria-label="Loja pronta para vender" className="mb-3 shrink-0 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-slate-900">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-extrabold">Loja pronta para vender</h2>
          <p className="text-xs text-slate-600">
            {progress.doneCount} de {progress.total} passos concluídos
          </p>
        </div>
        <button
          type="button"
          onClick={toggle}
          aria-expanded={!minimized}
          className="inline-flex h-9 items-center gap-1 rounded-lg px-2 text-xs font-bold text-slate-700 hover:bg-amber-100"
        >
          {minimized ? (
            <>
              Mostrar <ChevronDown className="h-4 w-4" />
            </>
          ) : (
            <>
              Minimizar <ChevronUp className="h-4 w-4" />
            </>
          )}
        </button>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-amber-200" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-amber-500" style={{ width: `${pct}%` }} />
      </div>
      {minimized ? null : (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {progress.steps.map((step) => (
            <li key={step.id}>
              <Link
                href={step.href}
                className={cn(
                  "flex h-full items-start gap-2 rounded-xl border bg-white p-3 text-left transition hover:border-amber-400",
                  step.done ? "border-emerald-200" : "border-slate-200",
                )}
              >
                {step.done ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" />}
                <span className="min-w-0">
                  <span className={cn("block text-sm font-bold", step.done && "text-slate-500 line-through")}>{step.title}</span>
                  <span className="block text-xs text-slate-500">{step.description}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
