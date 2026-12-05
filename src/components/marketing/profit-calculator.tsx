"use client";

import { ArrowRight, Check, MessageCircle, Percent } from "lucide-react";
import Link from "next/link";
import { useState, type CSSProperties } from "react";

import { signupHref } from "@/core/platform-site/lead-context";
import { formatWholeReais } from "@/core/platform-site/money-input";
import { CALCULATOR, PLANS, SIMULATOR } from "@/data/marketing-content";
import { recommendPlan, simulateRecoveredProfit, type SitePlan } from "@/lib/marketing-calculators";

import { amount, band, perDay } from "./pricing";
import { BUTTON, VARIANTS } from "./ui";

type SliderProps = {
  id: string;
  label: string;
  display: string;
  value: number;
  min: number;
  max: number;
  step: number;
  shortcuts: readonly { value: number; label: string }[];
  onChange: (value: number) => void;
};

/** Controle em pílula: valor em destaque, trilha preenchida até a posição e quatro atalhos para tocar. */
function Slider({ id, label, display, value, min, max, step, shortcuts, onChange }: SliderProps) {
  const fill = { "--fill": `${((value - min) / (max - min)) * 100}%` } as CSSProperties;
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold text-zinc-600">
        {label}
      </label>
      <p className="mt-3 inline-block rounded-full bg-bk-dark px-5 py-2 text-2xl font-extrabold tracking-tight text-white">{display}</p>
      <input id={id} type="range" min={min} max={max} step={step} value={value} aria-valuetext={display} onChange={(e) => onChange(Number(e.target.value))} style={fill} className="brasko-range mt-3" />
      <div role="group" aria-label={`Atalhos: ${label}`} className="mt-1 grid grid-cols-4 gap-2">
        {shortcuts.map((shortcut) => (
          <button key={shortcut.value} type="button" aria-pressed={shortcut.value === value} onClick={() => onChange(shortcut.value)} className={`min-h-11 rounded-full border text-xs font-bold transition-colors sm:text-sm ${shortcut.value === value ? "border-bk-accent bg-orange-50 text-orange-800" : "border-zinc-200 text-zinc-600 hover:border-zinc-400"}`}>
            {shortcut.label}
          </button>
        ))}
      </div>
    </div>
  );
}

const CUSTOMER_SHORTCUTS = SIMULATOR.customers.shortcuts.map((value) => ({ value, label: value.toLocaleString("pt-BR") }));

/** Calculadora unificada (Home e /planos): comissão que deixa de sair + vendas da recompra, no mesmo painel. */
export function ProfitCalculator({ plans = PLANS }: { plans?: readonly SitePlan[] }) {
  const [revenueCents, setRevenue] = useState(SIMULATOR.initialCents);
  const [customers, setCustomers] = useState(SIMULATOR.customers.initial);
  const [ratePercent, setRate] = useState(SIMULATOR.initialRate);
  const result = simulateRecoveredProfit({ revenueCents, ratePercent, activeCustomers: customers, ticketCents: SIMULATOR.ticketCents }, plans, SIMULATOR.repurchase);
  const revenue = `${formatWholeReais(revenueCents)}${revenueCents >= SIMULATOR.maxCents ? "+" : ""} / mês`;
  const plan = recommendPlan(revenueCents, plans);
  const href = signupHref({ revenueCents, customers, gainCents: result.monthlyCents });
  const total = `${result.monthlyCents >= 0 ? "+ " : ""}${formatWholeReais(result.monthlyCents)}`;
  const breakdown = [
    { icon: Percent, value: `${formatWholeReais(result.commissionCents)}/mês`, label: CALCULATOR.commissionLabel },
    { icon: MessageCircle, value: `+ ${formatWholeReais(result.repurchaseCents)}/mês`, label: CALCULATOR.repurchaseLabel },
  ];

  return (
    <div id="simulador" className="text-left">
      <div className="grid overflow-hidden rounded-3xl border border-zinc-200 bg-white text-zinc-950 shadow-xl shadow-zinc-900/5 lg:grid-cols-2">
        <div className="space-y-9 p-6 sm:p-10">
          <Slider id="faturamento" label={CALCULATOR.revenueLabel} display={revenue} value={revenueCents} min={SIMULATOR.minCents} max={SIMULATOR.maxCents} step={SIMULATOR.stepCents} shortcuts={SIMULATOR.revenueShortcuts} onChange={setRevenue} />
          <div>
            <Slider id="clientes" label={CALCULATOR.customersLabel} display={`${customers.toLocaleString("pt-BR")} clientes`} value={customers} min={SIMULATOR.customers.min} max={SIMULATOR.customers.max} step={SIMULATOR.customers.step} shortcuts={CUSTOMER_SHORTCUTS} onChange={setCustomers} />
            {result.baseLooksLarge ? <p className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">{CALCULATOR.baseWarning}</p> : null}
          </div>
          <fieldset>
            <legend className="text-sm font-semibold text-zinc-600">{CALCULATOR.rateLabel}</legend>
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

        <div className="brasko-dark flex flex-col justify-center gap-6 p-6 sm:p-10">
          <div aria-live="polite" className="space-y-6">
            <div>
              <p className="text-sm font-bold">{CALCULATOR.totalLabel}</p>
              <p className="mt-2 text-4xl font-extrabold tracking-tight text-emerald-400 sm:text-5xl">
                {total}
                <span className="text-base font-bold"> / mês</span>
              </p>
              <p className="mt-3 inline-block rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-sm font-bold text-emerald-300">{formatWholeReais(result.yearlyCents)} / ano</p>
            </div>
            <ul className="grid grid-cols-2 gap-3">
              {breakdown.map(({ icon: ItemIcon, value, label }) => (
                <li key={label} className="rounded-2xl border border-white/10 bg-white/[0.04] p-3 sm:p-4">
                  <span aria-hidden className="grid size-9 place-items-center rounded-xl bg-white/5 text-orange-400">
                    <ItemIcon className="size-4" />
                  </span>
                  <p className="mt-3 text-base font-extrabold sm:text-xl">{value}</p>
                  <p className="mt-1 text-xs leading-snug text-zinc-400">{label}</p>
                </li>
              ))}
            </ul>
            {result.planPriceCents === null ? null : (
              <p className="flex items-center justify-between gap-3 border-t border-white/10 pt-4 text-sm text-zinc-400">
                {CALCULATOR.plan.discounted}
                <span className="shrink-0 font-extrabold text-white">− R$ {amount(result.planPriceCents)}/mês</span>
              </p>
            )}
          </div>
          <div>
            <Link href={href} className={`${BUTTON} ${VARIANTS.primary} w-full`}>
              {CALCULATOR.cta}
              <ArrowRight aria-hidden className="size-4 shrink-0" />
            </Link>
            <p className="mt-3 text-center text-xs text-zinc-400">{SIMULATOR.note}</p>
          </div>
        </div>
      </div>

      <div className="mt-5 flex flex-col gap-5 rounded-3xl border border-zinc-200 bg-white p-6 text-zinc-950 sm:p-8 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex gap-4">
          <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-bk-accent text-white">
            <Check className="size-5" strokeWidth={3} />
          </span>
          <div>
            <p className="text-lg font-extrabold">{CALCULATOR.plan.title}</p>
            <p className="mt-1 max-w-2xl text-sm text-zinc-600">{CALCULATOR.plan.text}</p>
          </div>
        </div>
        {result.planPriceCents === null ? null : (
          <div aria-live="polite" className="shrink-0 lg:ml-auto lg:text-right">
            <p className="text-3xl font-extrabold tracking-tight">
              R$ {amount(result.planPriceCents)}
              <span className="text-sm font-bold text-zinc-500"> /mês</span>
            </p>
            <p className="mt-0.5 text-sm font-bold text-bk-accent">
              {perDay(result.planPriceCents)} {CALCULATOR.plan.perDay}
            </p>
            <p className="mt-0.5 text-xs text-zinc-500">{band(plan, plans)}</p>
          </div>
        )}
        <Link href={CALCULATOR.plan.href} className={`${BUTTON} ${VARIANTS.dark} shrink-0`}>
          {CALCULATOR.plan.cta}
          <ArrowRight aria-hidden className="size-4 shrink-0" />
        </Link>
      </div>
    </div>
  );
}
