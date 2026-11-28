"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { dismissModuleGuide } from "@/actions/onboarding-admin";
import type { AssistantIdentity } from "@/core/onboarding/assistant";
import type { ModuleGuide } from "@/core/onboarding/guides";

import { AssistantAvatar } from "./assistant-avatar";

/** Cartão compacto da assistente no topo da tela de um módulo recém-ligado, com o mini-roteiro e "Entendi, ocultar guia". */
export function ModuleGuideCard({ guide, assistant }: { guide: ModuleGuide; assistant: AssistantIdentity }) {
  const [hidden, setHidden] = useState(false);
  const [pending, setPending] = useState(false);
  if (hidden) return null;

  async function dismiss() {
    setPending(true);
    try {
      const result = await dismissModuleGuide({ guide: guide.id });
      if (result.ok) setHidden(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <section aria-label={`Guia da ${assistant.name}`} className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-slate-900">
      <div className="flex items-start gap-3">
        <AssistantAvatar assistant={assistant} className="h-10 w-10" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-extrabold">
            {assistant.name} · {guide.title}
          </p>
          <p className="text-xs text-slate-600">{guide.intro}</p>
          <ol className="mt-2 grid gap-1.5 sm:grid-cols-3">
            {guide.steps.map((step, i) => (
              <li key={step.href}>
                <Link href={step.href} className="flex h-full items-start gap-2 rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-semibold hover:border-amber-400">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-500 text-[11px] font-bold text-white">{i + 1}</span>
                  <span className="min-w-0 flex-1">{step.title}</span>
                  <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                </Link>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <div className="mt-3 flex justify-end">
        <button type="button" onClick={dismiss} disabled={pending} className="h-9 rounded-lg px-3 text-xs font-bold text-slate-700 hover:bg-amber-100 disabled:opacity-60">
          Entendi, ocultar guia
        </button>
      </div>
    </section>
  );
}
