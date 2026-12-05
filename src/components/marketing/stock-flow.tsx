"use client";

/**
 * Destaque da nota ao estoque: foto da compra, conferência (como a tela real "Aprovar e Lançar na DRE") e a baixa
 * automática a cada venda. Dados fictícios; a conta da baixa é demonstrativa.
 */
import { Camera, Check, RotateCcw, ShoppingBag } from "lucide-react";
import { useState } from "react";

import { formatCents } from "@/core/platform-site/money-input";
import { DEMO_STOCK, STOCK_FLOW } from "@/data/marketing-demo";

import { CONTAINER, Highlight, SECTION, SectionHeading } from "./ui";

const total = DEMO_STOCK.purchase.reduce((sum, item) => sum + item.totalCents, 0);
const quantity = (value: number) => value.toLocaleString("pt-BR");

function ReceiptPhoto() {
  return (
    <div className="grid place-items-center rounded-2xl bg-zinc-800 p-5">
      <div className="w-full max-w-56 -rotate-2 rounded-sm bg-[#fbfaf6] p-4 font-mono text-[10px] leading-relaxed text-zinc-800 shadow-xl">
        <p className="text-center text-xs font-bold">{DEMO_STOCK.supplier}</p>
        <p className="text-center text-zinc-500">CUPOM FISCAL • {DEMO_STOCK.date}</p>
        <ul className="mt-2 border-y border-dashed border-zinc-300 py-2">
          {DEMO_STOCK.purchase.map((item) => (
            <li key={item.raw} className="flex justify-between gap-2">
              <span>{item.raw}</span>
              <span className="shrink-0">{formatCents(item.totalCents)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 flex justify-between font-bold">
          <span>TOTAL</span>
          <span>{formatCents(total)}</span>
        </p>
      </div>
      <p className="mt-4 flex items-center gap-1.5 text-xs font-bold text-white">
        <Camera aria-hidden className="size-4" /> Fotografar / Enviar Notinha
      </p>
    </div>
  );
}

function Review({ approved, onApprove }: { approved: boolean; onApprove: () => void }) {
  return (
    <div className="space-y-2 rounded-2xl border border-zinc-200 bg-slate-50 p-3 text-slate-900">
      <div className="rounded-xl border border-slate-200 bg-white p-3">
        <p className="flex justify-between gap-2 text-sm font-extrabold">
          <span>{DEMO_STOCK.supplier}</span>
          <span>{formatCents(total)}</span>
        </p>
        <p className="mt-1 text-[11px] text-slate-600">
          Compra de {DEMO_STOCK.date} · <span className="rounded-full bg-sky-100 px-2 py-0.5 font-semibold text-sky-800">Leitura por IA</span>
        </p>
      </div>
      {DEMO_STOCK.purchase.map((item) => (
        <div key={item.raw} className="rounded-xl border border-slate-200 bg-white p-2.5">
          <p className="text-xs font-semibold">{item.ingredient}</p>
          <p className="mt-0.5 text-[11px] font-semibold text-emerald-700">
            Entra {quantity(item.baseQty)} {item.unit} · {formatCents(item.totalCents)}
          </p>
        </div>
      ))}
      <button type="button" disabled={approved} onClick={onApprove} className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-bk-accent text-xs font-extrabold text-white disabled:bg-emerald-600">
        {approved ? <Check aria-hidden className="size-4" strokeWidth={3} /> : null}
        {approved ? "Notinha lançada" : "Aprovar e Lançar na DRE"}
      </button>
    </div>
  );
}

function Balances({ approved, sold, onSell }: { approved: boolean; sold: number; onSell: () => void }) {
  return (
    <div className="space-y-2 rounded-2xl border border-zinc-200 bg-slate-50 p-3 text-slate-900">
      <p className="px-1 text-xs font-extrabold">Estoque</p>
      <ul aria-live="polite" className="space-y-2">
        {DEMO_STOCK.purchase.map((item) => {
          const full = item.before + item.baseQty;
          const now = Math.max(0, item.before + (approved ? item.baseQty : 0) - sold * item.perSale);
          const low = now <= item.minimum;
          return (
            <li key={item.raw} className="rounded-xl border border-slate-200 bg-white p-2.5">
              <p className="flex justify-between gap-2 text-xs font-semibold">
                <span>{item.ingredient}</span>
                <span className="font-mono font-extrabold">
                  {quantity(now)} {item.unit}
                </span>
              </p>
              <span aria-hidden className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-slate-100">
                <i className={`block h-full rounded-full transition-all duration-500 ${low ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${Math.min(100, (now / full) * 100)}%` }} />
              </span>
              <p className={`mt-1 text-[10px] ${low ? "font-bold text-amber-700" : "text-slate-500"}`}>
                {low ? "Abaixo do mínimo: hora de comprar" : `${item.perSale} ${item.unit} por ${DEMO_STOCK.product}`}
              </p>
            </li>
          );
        })}
      </ul>
      <button type="button" onClick={onSell} className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-bk-dark px-2 text-xs font-extrabold text-white">
        <ShoppingBag aria-hidden className="size-4 shrink-0" /> Simular venda de {DEMO_STOCK.perOrder}x {DEMO_STOCK.product}
      </button>
    </div>
  );
}

export function StockFlow() {
  const [approved, setApproved] = useState(false);
  const [sold, setSold] = useState(0);
  const screens = [
    <ReceiptPhoto key="photo" />,
    <Review key="review" approved={approved} onApprove={() => setApproved(true)} />,
    <Balances key="stock" approved={approved} sold={sold} onSell={() => setSold((n) => n + DEMO_STOCK.perOrder)} />,
  ];

  return (
    <section id="estoque" className={`border-t border-zinc-200/80 bg-white ${SECTION}`}>
      <div className={CONTAINER}>
        <p className="mb-4 text-center">
          <span className="inline-block rounded-full border border-orange-200 bg-orange-50 px-4 py-2 text-[11px] font-extrabold uppercase tracking-wider text-orange-800">{STOCK_FLOW.badge}</span>
        </p>
        <SectionHeading title={STOCK_FLOW.title} text={STOCK_FLOW.text} />
        <ol className="mt-12 grid items-start gap-5 lg:grid-cols-3">
          {STOCK_FLOW.steps.map((step, i) => (
            <li key={step.title} className="mx-auto flex h-full w-full max-w-md flex-col gap-4 rounded-3xl border border-zinc-200/80 bg-bk-alt p-4 sm:p-5">
              <div>
                <p className="font-mono text-xl font-bold text-bk-accent">0{i + 1}</p>
                <h3 className="mt-1 text-lg font-extrabold">{step.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-zinc-600">{step.text}</p>
              </div>
              {screens[i]}
            </li>
          ))}
        </ol>
        <div className="mt-6 flex flex-col items-center gap-3 text-center">
          <p className="max-w-2xl text-xs text-zinc-500">{STOCK_FLOW.note}</p>
          {approved || sold ? (
            <button
              type="button"
              onClick={() => {
                setApproved(false);
                setSold(0);
              }}
              className="inline-flex min-h-11 items-center gap-1.5 text-xs font-bold text-zinc-600 underline underline-offset-4"
            >
              <RotateCcw aria-hidden className="size-3.5" /> Recomeçar a demonstração
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
