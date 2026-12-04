"use client";

import { useState } from "react";

import { centsFromInput, formatCents } from "@/core/platform-site/money-input";
import { CMV_PAGE } from "@/data/marketing-content";
import { calculateCmv, CMV_ATTENTION_MAX, CMV_IDEAL_MAX, type CmvInput, type CmvLevel } from "@/lib/marketing-calculators";

import { LeadCta } from "./lead-dialog";
import { CARD, CheckList } from "./ui";

type Field = keyof CmvInput;
const FIELDS = Object.keys(CMV_PAGE.fields) as Field[];
const LEVELS = Object.keys(CMV_PAGE.levels) as CmvLevel[];
const EMPTY: Record<Field, number | null> = { openingStockCents: null, purchasesCents: null, closingStockCents: null, revenueCents: null };

/* Cores do semáforo: fixas, não seguem a cor da marca. */
const TONE: Record<CmvLevel, { bar: string; box: string }> = {
  IDEAL: { bar: "bg-emerald-500", box: "border-emerald-300 bg-emerald-50 text-emerald-900" },
  ATTENTION: { bar: "bg-amber-400", box: "border-amber-300 bg-amber-50 text-amber-900" },
  ALERT: { bar: "bg-red-600", box: "border-red-300 bg-red-50 text-red-900" },
};

/** Escala da barra: 0% a 60%; acima disso o marcador fica no fim. */
const SCALE = 60;
const width = (from: number, to: number) => ({ width: `${((to - from) / SCALE) * 100}%` });

export function CmvCalculator({ salesWhatsAppUrl }: { salesWhatsAppUrl: string | null }) {
  const [values, setValues] = useState(EMPTY);
  const ready = FIELDS.some((f) => values[f] !== null);
  const result = calculateCmv({
    openingStockCents: values.openingStockCents ?? 0,
    purchasesCents: values.purchasesCents ?? 0,
    closingStockCents: values.closingStockCents ?? 0,
    revenueCents: values.revenueCents ?? 0,
  });
  const level = result.level ? CMV_PAGE.levels[result.level] : null;
  const percent = result.percent === null ? null : `${result.percent.toLocaleString("pt-BR")}%`;

  /* A chamada acompanha o diagnóstico: com CMV alto, mostra quanto a margem ganha. */
  const recover = result.recoverableCents > 0;
  const cta = recover ? CMV_PAGE.cta.waste : CMV_PAGE.cta.ideal;
  const ctaTitle = recover ? `${formatCents(result.recoverableCents)} a mais de margem por mês ${cta.title}` : cta.title;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <form className={`${CARD} grid gap-4`} onSubmit={(e) => e.preventDefault()}>
        {FIELDS.map((field) => {
          const value = values[field];
          return (
            <label key={field} className="grid gap-1.5 text-sm font-medium">
              {CMV_PAGE.fields[field]}
              <input
                inputMode="numeric"
                autoComplete="off"
                placeholder="R$ 0,00"
                value={value === null ? "" : formatCents(value)}
                onChange={(e) => setValues((v) => ({ ...v, [field]: centsFromInput(e.target.value) }))}
                className="h-12 w-full rounded-xl border border-zinc-300 bg-white px-4 text-base font-medium outline-none focus:border-bk-accent"
              />
            </label>
          );
        })}
        <button type="button" onClick={() => setValues(EMPTY)} className="justify-self-start text-sm font-medium text-zinc-500 underline">
          Limpar
        </button>
      </form>

      <div className={`${CARD} space-y-5`} aria-live="polite">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-zinc-50 p-4">
            <p className="text-xs font-medium text-zinc-500">CMV (R$)</p>
            <p className="mt-1 break-words text-xl font-semibold sm:text-2xl">{ready ? formatCents(result.cmvCents) : "—"}</p>
          </div>
          <div className="rounded-2xl bg-zinc-50 p-4">
            <p className="text-xs font-medium text-zinc-500">CMV (%)</p>
            <p className="mt-1 text-xl font-semibold sm:text-2xl">{percent ?? "—"}</p>
          </div>
        </div>
        <div>
          <div className="relative">
            <div className="flex h-4 overflow-hidden rounded-full">
              <span className={TONE.IDEAL.bar} style={width(0, CMV_IDEAL_MAX)} />
              <span className={TONE.ATTENTION.bar} style={width(CMV_IDEAL_MAX, CMV_ATTENTION_MAX)} />
              <span className={TONE.ALERT.bar} style={width(CMV_ATTENTION_MAX, SCALE)} />
            </div>
            {result.percent === null ? null : (
              <span aria-hidden className="absolute -top-1 h-6 w-1.5 -translate-x-1/2 rounded-full bg-zinc-950 ring-2 ring-white transition-all" style={{ left: `${Math.min(100, (result.percent / SCALE) * 100)}%` }} />
            )}
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-600">
            {LEVELS.map((key) => (
              <li key={key} className="flex items-center gap-1.5">
                <i className={`size-2.5 rounded-full ${TONE[key].bar}`} />
                {CMV_PAGE.levels[key].label}: {CMV_PAGE.levels[key].range}
              </li>
            ))}
          </ul>
        </div>
        {level && result.level ? (
          <div className={`rounded-2xl border p-5 ${TONE[result.level].box}`}>
            <p className="font-semibold">
              {level.label}: {percent}
            </p>
            <CheckList items={level.tips} className="mt-3 space-y-2 text-sm" />
          </div>
        ) : (
          <p className="rounded-2xl border border-dashed border-zinc-300 p-5 text-sm text-zinc-600">{result.inconsistent ? CMV_PAGE.inconsistent : CMV_PAGE.missingRevenue}</p>
        )}
        <div className="rounded-2xl border border-zinc-200/80 bg-bk-alt p-6">
          <p className="font-semibold">{ctaTitle}</p>
          <p className="mt-1 text-sm text-zinc-600">{cta.text}</p>
          <LeadCta label={CMV_PAGE.cta.button} salesWhatsAppUrl={salesWhatsAppUrl} className="mt-4 w-full" />
        </div>
      </div>
    </div>
  );
}
