"use client";

import { Minus, Plus } from "lucide-react";
import { useState } from "react";

import { cartSummary, changeQuantity, DEMO_MENU, demoConfirmation, type DemoCart, type DemoCheckout } from "@/core/platform-site/demo-store";
import { formatCents } from "@/core/platform-site/money-input";
import { DEMO_STORE_PAGE } from "@/data/marketing-content";
import { DEMO_MESSAGES } from "@/data/marketing-demo";

import { LeadCta } from "./lead-dialog";
import { BurgerArt, Phone, WhatsAppScreen } from "./screens";
import { BUTTON, VARIANTS } from "./ui";

const CATEGORIES = [...new Set(DEMO_MENU.map((item) => item.category))];
const STEP = "grid size-11 shrink-0 place-items-center rounded-full border border-zinc-200 bg-white disabled:opacity-40";

function Choice<T extends string>({ legend, name, value, options, onChange }: { legend: string; name: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void }) {
  return (
    <fieldset>
      <legend className="text-sm font-extrabold">{legend}</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((option) => (
          <label key={option.value} className={`inline-flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-sm font-bold focus-within:ring-2 focus-within:ring-bk-accent ${option.value === value ? "border-bk-dark bg-bk-dark text-white" : "border-zinc-200 text-zinc-600"}`}>
            <input type="radio" name={name} checked={option.value === value} onChange={() => onChange(option.value)} className="sr-only" />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** O dono experimenta a vitrine como cliente: monta o carrinho, escolhe e vê o que aconteceria. Nada sai do navegador. */
export function DemoStore({ salesWhatsAppUrl }: { salesWhatsAppUrl: string | null }) {
  const [cart, setCart] = useState<DemoCart>({});
  const [mode, setMode] = useState<"delivery" | "pickup">("delivery");
  const [payment, setPayment] = useState<DemoCheckout["payment"]>("CARD_ON_DELIVERY");
  const [done, setDone] = useState(false);
  const delivery = mode === "delivery";
  const summary = cartSummary(cart, delivery);

  if (done) {
    return (
      <div className="grid items-start gap-8 lg:grid-cols-2">
        <Phone className="mx-auto w-full max-w-80">
          <WhatsAppScreen
            messages={[
              { from: "store", text: demoConfirmation(cart, { delivery, payment }) },
              ...(delivery ? [{ from: "store" as const, text: DEMO_MESSAGES.outForDelivery }] : []),
            ]}
            className="min-h-[22rem]"
          />
        </Phone>
        <div role="status">
          <h2 className="text-2xl font-extrabold tracking-tight">{DEMO_STORE_PAGE.doneTitle}</h2>
          <ol className="mt-5 space-y-3">
            {DEMO_STORE_PAGE.doneSteps.map((step, i) => (
              <li key={step} className="flex gap-3 rounded-2xl border border-zinc-200/80 bg-white p-4 text-sm">
                <span className="font-mono font-extrabold text-bk-accent">0{i + 1}</span>
                {step}
              </li>
            ))}
          </ol>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <LeadCta label={DEMO_STORE_PAGE.cta} salesWhatsAppUrl={salesWhatsAppUrl} />
            <button
              type="button"
              onClick={() => {
                setCart({});
                setDone(false);
              }}
              className={`${BUTTON} ${VARIANTS.outline}`}
            >
              {DEMO_STORE_PAGE.again}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1.4fr_1fr]">
      <div className="overflow-hidden rounded-3xl border border-zinc-200/80 bg-white">
        <div className="brasko-dark flex items-center justify-between gap-3 px-5 py-4">
          <p className="font-extrabold">Sua Loja</p>
          <p className="flex items-center gap-2 text-xs font-bold text-emerald-300">
            <i aria-hidden className="size-2 rounded-full bg-emerald-400" /> Aberta
          </p>
        </div>
        <div className="bg-[#2a1409]">
          <BurgerArt className="mx-auto h-36 w-60" />
        </div>
        {CATEGORIES.map((category) => (
          <div key={category} className="px-5 py-4">
            <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-zinc-500">{category}</h2>
            <ul className="mt-2 divide-y divide-zinc-100">
              {DEMO_MENU.filter((item) => item.category === category).map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-40 flex-1">
                    <h3 className="font-extrabold">{item.name}</h3>
                    <p className="text-[13px] text-zinc-500">{item.description}</p>
                    <p className="mt-1 text-sm font-extrabold text-bk-accent">{formatCents(item.priceCents)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" aria-label={`Tirar ${item.name}`} disabled={!cart[item.id]} onClick={() => setCart((c) => changeQuantity(c, item.id, -1))} className={STEP}>
                      <Minus aria-hidden className="size-4" />
                    </button>
                    <span aria-live="polite" className="w-6 text-center text-sm font-extrabold tabular-nums">
                      {cart[item.id] ?? 0}
                    </span>
                    <button type="button" aria-label={`Adicionar ${item.name}`} onClick={() => setCart((c) => changeQuantity(c, item.id, 1))} className={`${STEP} !border-bk-accent !bg-bk-accent text-white`}>
                      <Plus aria-hidden className="size-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="space-y-5 rounded-3xl border border-zinc-200/80 bg-white p-6 lg:sticky lg:top-28">
        <h2 className="text-lg font-extrabold">{DEMO_STORE_PAGE.cartTitle}</h2>
        {summary.count === 0 ? (
          <p className="text-sm text-zinc-500">{DEMO_STORE_PAGE.emptyCart}</p>
        ) : (
          <ul className="space-y-1.5 text-sm">
            {summary.lines.map((line) => (
              <li key={line.item.id} className="flex justify-between gap-3">
                <span>
                  {line.quantity}x {line.item.name}
                </span>
                <span className="font-mono">{formatCents(line.totalCents)}</span>
              </li>
            ))}
          </ul>
        )}
        <Choice legend="Como receber" name="receber" value={mode} onChange={setMode} options={[{ value: "delivery", label: "Entrega" }, { value: "pickup", label: "Retirada" }]} />
        <Choice legend="Pagamento" name="pagamento" value={payment} onChange={setPayment} options={[{ value: "CARD_ON_DELIVERY", label: "Cartão na hora" }, { value: "CASH", label: "Dinheiro" }]} />
        <dl className="space-y-1 border-t border-zinc-200 pt-4 text-sm">
          <div className="flex justify-between text-zinc-500">
            <dt>Entrega (exemplo)</dt>
            <dd className="font-mono">{formatCents(summary.feeCents)}</dd>
          </div>
          <div className="flex justify-between text-lg font-extrabold">
            <dt>Total</dt>
            <dd className="font-mono">{formatCents(summary.totalCents)}</dd>
          </div>
        </dl>
        <button type="button" disabled={summary.count === 0} onClick={() => setDone(true)} className={`${BUTTON} ${VARIANTS.primary} w-full disabled:opacity-50`}>
          {DEMO_STORE_PAGE.submit}
        </button>
        <p className="text-xs leading-relaxed text-zinc-500">{DEMO_STORE_PAGE.note}</p>
      </div>
    </div>
  );
}
