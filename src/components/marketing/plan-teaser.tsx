"use client";

import { ArrowRight, Check } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { formatWholeReais } from "@/core/platform-site/money-input";
import { PLAN_TEASER, PLANS, PRICING, SIMULATOR } from "@/data/marketing-content";
import { simulateProfit, type SitePlan } from "@/lib/marketing-calculators";

import { LeadCta } from "./lead-dialog";
import { amount } from "./pricing";
import { CONTAINER, SECTION, SectionHeading } from "./ui";

/** Resumo na Home: quanto fica no aplicativo em R$ e, ao lado, o plano da faixa de faturamento escolhida. */
export function PlanTeaser({ salesWhatsAppUrl, plans = PLANS }: { salesWhatsAppUrl: string | null; plans?: readonly SitePlan[] }) {
  const [revenueCents, setRevenue] = useState(SIMULATOR.initialCents);
  const [ratePercent, setRate] = useState(SIMULATOR.initialRate);
  const result = simulateProfit({ revenueCents, ratePercent, ticketCents: SIMULATOR.ticketCents }, [...plans]);
  const revenue = `${formatWholeReais(revenueCents)}${revenueCents >= SIMULATOR.maxCents ? "+" : ""}`;
  const price = result.planPriceCents;

  return (
    <section id="perdas" className={`border-t border-zinc-200/80 bg-bk-alt ${SECTION}`}>
      <div className={CONTAINER}>
        <SectionHeading title={PLAN_TEASER.title} text={PLAN_TEASER.text} />
        <div className="mt-12 grid items-stretch gap-5 lg:grid-cols-[1.25fr_1fr]">
          <div className="flex flex-col rounded-3xl border border-zinc-200/80 bg-white p-6 shadow-xl shadow-zinc-900/5 sm:p-8">
            <label htmlFor="perda-faturamento" className="text-sm font-semibold text-zinc-600">
              {PLAN_TEASER.revenueLabel}
            </label>
            <p className="mt-1 text-4xl font-extrabold tracking-tight text-zinc-950">{revenue}</p>
            <input id="perda-faturamento" type="range" min={SIMULATOR.minCents} max={SIMULATOR.maxCents} step={SIMULATOR.stepCents} value={revenueCents} aria-valuetext={revenue} onChange={(e) => setRevenue(Number(e.target.value))} className="mt-3 h-8 w-full cursor-pointer touch-pan-y accent-[var(--brasko-accent)]" />
            <fieldset className="mt-4 flex flex-wrap items-center gap-2">
              <legend className="mb-2 text-sm font-semibold text-zinc-600">{PLAN_TEASER.rateLabel}</legend>
              {SIMULATOR.rates.map((rate) => (
                <label key={rate} className={`inline-flex min-h-10 cursor-pointer items-center rounded-full border px-5 text-sm font-bold focus-within:ring-2 focus-within:ring-bk-accent ${rate === ratePercent ? "border-bk-dark bg-bk-dark text-white" : "border-zinc-200 text-zinc-600 hover:border-zinc-400"}`}>
                  <input type="radio" name="taxa-resumo" value={rate} checked={rate === ratePercent} onChange={() => setRate(rate)} className="sr-only" />
                  {rate}%
                </label>
              ))}
            </fieldset>

            <div aria-live="polite" className="mt-7 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-orange-200 bg-orange-50 p-5">
                <p className="text-sm font-semibold text-orange-900">{PLAN_TEASER.monthLabel}</p>
                <p className="mt-1 text-3xl font-extrabold tracking-tight text-bk-accent">{formatWholeReais(result.commissionCents)}</p>
              </div>
              <div className="rounded-2xl bg-bk-dark p-5 text-white">
                <p className="text-sm font-semibold text-zinc-300">{PLAN_TEASER.yearLabel}</p>
                <p className="mt-1 text-3xl font-extrabold tracking-tight text-orange-400">{formatWholeReais(result.commissionCents * 12)}</p>
              </div>
            </div>
            <p className="mt-4 text-sm font-semibold text-zinc-800">{PLAN_TEASER.alsoLost}</p>
            <Link href="/planos#simulador" className="mt-2 inline-flex min-h-10 items-center gap-2 self-start text-sm font-extrabold text-bk-accent underline underline-offset-4">
              {PLAN_TEASER.fullLink}
              <ArrowRight aria-hidden className="size-4" />
            </Link>
            <p className="mt-auto pt-4 text-xs leading-relaxed text-zinc-500">{PLAN_TEASER.note}</p>
          </div>

          <div className="brasko-orange flex flex-col rounded-3xl bg-bk-accent p-6 text-white sm:p-8">
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.2em]">{PRICING.eyebrow}</p>
            <div aria-live="polite" className="mt-4">
              {price === null ? (
                <p className="text-4xl font-extrabold tracking-tight">{PRICING.onRequest}</p>
              ) : (
                <>
                  <p className="text-5xl font-extrabold tracking-tight">
                    R$ {amount(price)}
                    <span className="text-base font-bold">/mês</span>
                  </p>
                  {result.monthlyGainCents > 0 ? (
                    <p className="mt-2 text-sm font-bold">
                      {PLAN_TEASER.keepLabel} {formatWholeReais(result.monthlyGainCents)} por mês.
                    </p>
                  ) : null}
                </>
              )}
              <p className="mt-2 font-semibold">{PLAN_TEASER.planText}</p>
            </div>
            <ul className="mt-6 space-y-3 rounded-2xl bg-white p-5 text-sm font-semibold text-zinc-950">
              {PLAN_TEASER.included.map((item) => (
                <li key={item} className="flex gap-3">
                  <Check aria-hidden className="size-5 shrink-0 text-emerald-600" strokeWidth={3} />
                  {item}
                </li>
              ))}
            </ul>
            <div className="mt-auto grid gap-2.5 pt-6">
              <LeadCta label={price === null ? PRICING.ctaOnRequest : PRICING.cta} salesWhatsAppUrl={salesWhatsAppUrl} className="w-full !bg-white !text-zinc-950 hover:!bg-zinc-100" />
              <Link href="/planos" className="inline-flex min-h-11 items-center justify-center text-sm font-extrabold underline underline-offset-4">
                {PLAN_TEASER.plansLink}
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
