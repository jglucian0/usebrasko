"use client";

import { Check } from "lucide-react";
import { useState } from "react";

import { formatWholeReais } from "@/core/platform-site/money-input";
import { PLANS, PLANS_PAGE, PRICING } from "@/data/marketing-content";
import { planPrice, recommendPlan, type SitePlan } from "@/lib/marketing-calculators";

import { LeadCta } from "./lead-dialog";
import { CONTAINER, Highlight, Icon } from "./ui";

const { slider } = PRICING;

/** "149,90" a partir de centavos; sem centavos quando redondo ("120"). */
export const amount = (cents: number) => formatWholeReais(cents - (cents % 100)).replace("R$ ", "") + (cents % 100 ? `,${String(cents % 100).padStart(2, "0")}` : "");

/** Custo por dia, arredondado para baixo no centavo (R$ 89,90 por mês = R$ 2,99). */
export const perDay = (cents: number) => `R$ ${amount(Math.floor(cents / 30))}`;

/** Faixa de faturamento do plano, escrita para o dono. */
export function band(plan: SitePlan, plans: readonly SitePlan[]) {
  const index = plans.findIndex((p) => p.id === plan.id);
  const floor = index > 0 ? plans[index - 1].maxRevenueCents : null;
  if (plan.maxRevenueCents === null) return floor ? `Acima de ${formatWholeReais(floor)} por mês` : "Qualquer faturamento";
  return floor ? `Entre ${formatWholeReais(floor)} e ${formatWholeReais(plan.maxRevenueCents)} por mês` : `Até ${formatWholeReais(plan.maxRevenueCents)} por mês`;
}

/** Plano único: o faturamento escolhe a faixa; ao lado, tudo o que vem junto. */
export function Pricing({ salesWhatsAppUrl, plans = PLANS }: { salesWhatsAppUrl: string | null; plans?: readonly SitePlan[] }) {
  const [revenueCents, setRevenue] = useState(slider.initialCents);
  const plan = recommendPlan(revenueCents, [...plans]);
  const price = planPrice(revenueCents, plan);
  const revenue = `${formatWholeReais(revenueCents)}${revenueCents >= slider.maxCents ? "+" : ""}`;
  const headline = price === null ? PRICING.included.title : PRICING.included.titleWithPrice.replace("{dia}", perDay(price));

  return (
    <div className={`${CONTAINER} grid items-stretch gap-6 !px-3 sm:!px-6 lg:grid-cols-2`}>
      <div className="flex flex-col rounded-3xl border border-zinc-200/80 bg-white p-6 shadow-xl shadow-zinc-900/5 sm:p-8">
        <p className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-zinc-500">
          <i aria-hidden className="size-1.5 rounded-full bg-bk-accent" />
          {PRICING.eyebrow}
        </p>
        <div className="mt-6 rounded-2xl border border-zinc-200/80 bg-bk-alt p-5">
          <label htmlFor="plano-faturamento" className="block text-center text-sm text-zinc-600">
            {PRICING.question}
          </label>
          <p className="mt-3 rounded-full bg-bk-accent py-2.5 text-center text-xl font-extrabold text-white">{revenue}</p>
          <input id="plano-faturamento" type="range" min={slider.minCents} max={slider.maxCents} step={slider.stepCents} value={revenueCents} aria-valuetext={revenue} onChange={(e) => setRevenue(Number(e.target.value))} className="mt-4 h-8 w-full cursor-pointer touch-pan-y accent-[var(--brasko-accent)]" />
          <p aria-hidden className="flex justify-between font-mono text-[10px] text-zinc-400">
            {slider.ticks.map((tick) => (
              <span key={tick}>{tick}</span>
            ))}
          </p>
        </div>

        <div aria-live="polite" className="py-8 text-center text-zinc-950">
          {price === null ? (
            <p className="text-5xl font-extrabold tracking-tight">{PRICING.onRequest}</p>
          ) : (
            <p className="flex items-start justify-center gap-1">
              <span className="mt-2 text-xl font-extrabold text-zinc-500">R$</span>
              <span className="text-7xl font-extrabold leading-none tracking-tight">{amount(price)}</span>
              <span className="self-end text-sm text-zinc-500">/mês</span>
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-zinc-200/80 bg-bk-alt p-5">
          <p className="text-sm font-extrabold text-zinc-950">
            {plan.name} • {band(plan, plans)}
          </p>
          <p className="mt-1.5 text-sm leading-relaxed text-zinc-600">
            {plan.summary} {price === null ? PRICING.onRequestText : PRICING.pricedText}
          </p>
        </div>
        <p className="mt-4 text-center text-xs text-zinc-500">
          {PRICING.footnote}{" "}
          <a href="#a-parte" className="underline underline-offset-2">
            {PRICING.footnoteLink}
          </a>
        </p>
        <LeadCta label={price === null ? PRICING.ctaOnRequest : PRICING.cta} salesWhatsAppUrl={salesWhatsAppUrl} className="mt-7 w-full !rounded-full" />
      </div>

      <div className="relative overflow-hidden rounded-3xl bg-bk-dark p-6 text-white sm:p-8">
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_45%_at_100%_0%,rgba(234,88,12,0.35),transparent_70%)]" />
        <div className="relative">
          <p className="font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-zinc-400">{PRICING.included.eyebrow}</p>
          <h2 className="mt-4 text-balance text-2xl font-extrabold !leading-snug tracking-tight sm:text-3xl [&_.brasko-hl]:text-orange-400">
            <Highlight text={headline} />
          </h2>
          <ul className="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {PLANS_PAGE.included.map((item) => (
              <li key={item.title} className="relative rounded-2xl border border-white/10 bg-white/[0.04] p-3.5">
                <span aria-hidden className="absolute right-2.5 top-2.5 grid size-5 place-items-center rounded-full bg-bk-accent">
                  <Check className="size-3" strokeWidth={4} />
                </span>
                <span className="grid size-9 place-items-center rounded-xl bg-white/5 text-orange-400">
                  <Icon name={item.icon} className="size-4" />
                </span>
                <h3 className="mt-3 text-[13px] font-extrabold leading-tight">{item.title}</h3>
              </li>
            ))}
          </ul>
          <ul className="mt-3 space-y-2.5">
            {PRICING.included.notes.map((note) => (
              <li key={note.title} className="flex gap-3 rounded-2xl border border-orange-500/30 bg-orange-500/10 p-4">
                <Icon name={note.icon} className="mt-0.5 size-5 shrink-0 text-orange-400" />
                <div>
                  <h3 className="text-sm font-extrabold">{note.title}</h3>
                  <p className="mt-1 text-[13px] leading-relaxed text-zinc-300">{note.text}</p>
                </div>
              </li>
            ))}
          </ul>
          <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
            {PRICING.included.highlights.map((item) => (
              <li key={item.title} className="rounded-2xl border border-dashed border-white/20 p-4">
                <p className="text-lg font-extrabold">{item.title}</p>
                <p className="mt-1 text-[13px] text-zinc-400">{item.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

/** Faixa de condições logo abaixo do plano. */
export function PricingPromises() {
  return (
    <ul className="mt-14 grid border-y border-zinc-200/80 bg-white sm:grid-cols-2 lg:grid-cols-4">
      {PRICING.promises.map((promise) => (
        <li key={promise.title} className="flex items-center gap-3 border-zinc-200/80 px-6 py-6 max-sm:border-b sm:border-r sm:last:border-r-0">
          <Icon name={promise.icon} className="size-5 shrink-0 text-bk-accent" />
          <p className="text-sm">
            <span className="block font-extrabold text-zinc-950">{promise.title}</span>
            <span className="text-zinc-500">{promise.text}</span>
          </p>
        </li>
      ))}
    </ul>
  );
}
