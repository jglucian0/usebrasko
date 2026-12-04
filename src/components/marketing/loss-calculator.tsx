"use client";

import { useState } from "react";

import { formatWholeReais } from "@/core/platform-site/money-input";
import { CTA, PLANS, SIMULATOR } from "@/data/marketing-content";
import { simulateLostProfit } from "@/lib/marketing-calculators";

import { LeadCta } from "./lead-dialog";

const RANGE = "mt-4 h-8 w-full cursor-pointer touch-pan-y accent-[var(--brasko-accent)]";
const span = (low: number, high: number) => `${formatWholeReais(low)} a ${formatWholeReais(high)}`;

/** Calculadora das duas perdas: comissão de aplicativo e clientes que não voltam. Usada na home e em /planos. */
export function LossCalculator({ salesWhatsAppUrl }: { salesWhatsAppUrl: string | null }) {
  const [revenueCents, setRevenue] = useState(SIMULATOR.initialCents);
  const [activeCustomers, setCustomers] = useState(SIMULATOR.customers.initial);
  const [ratePercent, setRate] = useState(SIMULATOR.initialRate);
  const result = simulateLostProfit({ revenueCents, ratePercent, activeCustomers, ticketCents: SIMULATOR.ticketCents }, PLANS, SIMULATOR.repurchase);
  const revenue = `${formatWholeReais(revenueCents)}${revenueCents >= SIMULATOR.maxCents ? "+" : ""}`;

  return (
    <div id="simulador" className="grid overflow-hidden rounded-3xl border border-zinc-200 bg-white text-left text-zinc-950 shadow-xl shadow-zinc-900/5 lg:grid-cols-2">
      <div className="space-y-10 p-6 sm:p-10">
        <div>
          <label htmlFor="faturamento" className="text-sm font-semibold text-zinc-600">
            Faturamento mensal no delivery
          </label>
          <p className="mt-1 text-4xl font-extrabold tracking-tight">{revenue}</p>
          <input id="faturamento" type="range" min={SIMULATOR.minCents} max={SIMULATOR.maxCents} step={SIMULATOR.stepCents} value={revenueCents} aria-valuetext={revenue} onChange={(e) => setRevenue(Number(e.target.value))} className={RANGE} />
        </div>
        <div>
          <label htmlFor="clientes" className="text-sm font-semibold text-zinc-600">
            Clientes que já compram de você
          </label>
          <p className="mt-1 text-4xl font-extrabold tracking-tight">{activeCustomers.toLocaleString("pt-BR")}</p>
          <input id="clientes" type="range" min={SIMULATOR.customers.min} max={SIMULATOR.customers.max} step={SIMULATOR.customers.step} value={activeCustomers} onChange={(e) => setCustomers(Number(e.target.value))} className={RANGE} />
        </div>
        <fieldset>
          <legend className="text-sm font-semibold text-zinc-600">Taxa atual no aplicativo</legend>
          <div className="mt-3 flex flex-wrap gap-2">
            {SIMULATOR.rates.map((rate) => (
              <label key={rate} className={`inline-flex min-h-11 cursor-pointer items-center rounded-full border px-6 text-sm font-bold transition-colors focus-within:ring-2 focus-within:ring-bk-accent ${rate === ratePercent ? "border-bk-dark bg-bk-dark text-white" : "border-zinc-200 text-zinc-600 hover:border-zinc-400"}`}>
                <input type="radio" name="taxa" value={rate} checked={rate === ratePercent} onChange={() => setRate(rate)} className="sr-only" />
                {rate}%
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      <div className="brasko-dark flex flex-col p-6 sm:p-10" aria-live="polite">
        <p className="text-sm text-zinc-400">Dinheiro deixado em comissões de app</p>
        <p className="mt-1 text-2xl font-extrabold text-orange-400">{formatWholeReais(result.commissionCents)} / mês</p>
        <p className="mt-6 text-sm text-zinc-400">Vendas que a recompra com a Malu pode trazer</p>
        <p className="mt-1 text-2xl font-extrabold text-amber-300">{span(result.recoveredMinCents, result.recoveredMaxCents)} / mês</p>
        <div className="mt-8 border-t border-white/10 pt-8">
          <p className="text-sm font-bold text-white">Impacto mensal no caixa</p>
          <p className="mt-2 text-balance text-3xl font-extrabold tracking-tight text-emerald-400 sm:text-4xl">{span(result.totalMinCents, result.totalMaxCents)}</p>
        </div>
        {result.baseLooksLarge ? <p className="mt-4 rounded-xl border border-amber-400/40 bg-amber-400/10 p-3 text-xs text-amber-200">Essa base parece grande para o faturamento informado. Vale conferir o número.</p> : null}
        <LeadCta label={CTA.save} salesWhatsAppUrl={salesWhatsAppUrl} className="mt-8 w-full" />
        <p className="mt-4 text-xs leading-relaxed text-zinc-500">
          {result.planPriceCents === null ? `Plano indicado: ${result.plan.name}. ` : `Mensalidade do plano ${result.plan.name} já descontada. `}
          {SIMULATOR.note}
        </p>
      </div>
    </div>
  );
}
