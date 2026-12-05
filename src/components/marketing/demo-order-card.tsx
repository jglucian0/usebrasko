/** Cartão de pedido da demonstração: a mesma estrutura e as mesmas classes de `components/admin/kds-order-card.tsx`. */
import { Bike, Clock, History, MapPin, MessageCircle, Printer, Repeat, Store, UtensilsCrossed, X } from "lucide-react";

import { advanceActionLabel, type DemoCard } from "@/core/platform-site/demo-pipeline";
import { formatCents } from "@/core/platform-site/money-input";

/* Mesmos limites de atraso do painel. */
const slaTone = (minutes: number) => (minutes >= 25 ? "bg-red-600 text-white" : minutes >= 15 ? "bg-amber-400 text-black" : "bg-emerald-600 text-white");

const TYPE = {
  Entrega: { tone: "bg-violet-500 text-white", icon: Bike, label: "Entrega" },
  Retirada: { tone: "bg-sky-400 text-black", icon: Store, label: "Retirada" },
  Mesa: { tone: "bg-orange-500 text-white", icon: UtensilsCrossed, label: "Mesa 04" },
};

/* Um pouco menores que os do painel: na tela reduzida os botões do tamanho real pesavam no cartão. */
const SQUARE = "grid size-8 shrink-0 place-items-center rounded-lg";

export function DemoOrderCard({ card, onAdvance }: { card: DemoCard; onAdvance: () => void }) {
  const type = TYPE[card.type];
  const TypeIcon = type.icon;
  const action = advanceActionLabel(card);
  return (
    <article className={`brasko-in space-y-2 rounded-xl border bg-white p-3 text-sm ${card.recovered ? "border-bk-accent ring-2 ring-bk-accent" : "border-slate-200"}`}>
      {card.recovered ? (
        <p className="flex w-fit items-center gap-1.5 rounded-md bg-bk-accent px-2 py-1 text-xs font-extrabold text-white">
          <Repeat aria-hidden className="size-3.5" /> Recompra • Malu IA
        </p>
      ) : null}
      <header className="flex items-center gap-2">
        <span className="text-xl font-extrabold leading-none">#{card.number}</span>
        <span className="text-xs tabular-nums text-slate-500">{card.time}</span>
        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-extrabold tabular-nums ${slaTone(card.minutes)}`}>
          <Clock aria-hidden className="size-3" />
          {card.minutes} min
        </span>
        <span className={`ml-auto inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-extrabold uppercase ${type.tone}`}>
          <TypeIcon aria-hidden className="size-3" />
          {type.label}
        </span>
      </header>

      {card.type === "Mesa" ? (
        <p className="text-xs text-slate-500">Garçom: {card.waiter}</p>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-sm font-bold">{card.customer}</p>
          <span className="inline-flex h-6 shrink-0 items-center gap-1 rounded-md bg-emerald-600 px-1.5 text-[11px] font-bold text-white">
            <MessageCircle aria-hidden className="size-3" /> WhatsApp
          </span>
        </div>
      )}

      {card.type === "Entrega" && card.column === 2 ? (
        <p className="inline-flex w-fit items-center gap-1 rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[11px] font-bold text-emerald-600">
          <Bike aria-hidden className="size-3" /> Com João
        </p>
      ) : null}

      {card.address ? (
        <div className="flex items-start justify-between gap-2 rounded-lg bg-slate-100 px-2 py-1.5 text-xs">
          <p className="line-clamp-2">{card.address}</p>
          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-white px-1.5 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200">
            <MapPin aria-hidden className="size-3" /> Ver pino
          </span>
        </div>
      ) : null}

      <ul className="space-y-1">
        {card.items.map((item) => (
          <li key={item.name}>
            <p className="text-base font-extrabold leading-tight">{item.name}</p>
            {item.addons ? <p className="mt-0.5 rounded-md bg-amber-300 px-2 py-1 text-xs font-bold text-black">+ {item.addons}</p> : null}
          </li>
        ))}
      </ul>

      {card.notes ? <p className="rounded-md border border-amber-400 bg-amber-300 px-2 py-1 text-xs font-extrabold text-black">⚠ OBS: {card.notes}</p> : null}

      <div className="flex items-center gap-1.5 border-t border-slate-200 pt-2">
        {/* O valor nunca encolhe; quem se ajusta é o botão, que quebra o texto em duas linhas se precisar. */}
        <div className="shrink-0 leading-tight">
          <p className="whitespace-nowrap text-[11px] text-slate-500">{card.payment}</p>
          <p className="whitespace-nowrap font-mono text-lg font-extrabold tabular-nums text-[#FF5A1F]">{formatCents(card.totalCents)}</p>
        </div>
        <button type="button" onClick={onAdvance} aria-label={`${action}: pedido ${card.number}`} className={`ml-auto h-8 min-w-0 shrink rounded-lg px-3 text-xs font-bold leading-tight text-white ${card.column === 2 ? "bg-emerald-600 hover:bg-emerald-700" : "bg-[#FF5A1F] hover:bg-[#E64A12]"}`}>
          {action}
        </button>
        <span aria-hidden className={`${SQUARE} border border-slate-200`}>
          <X className="size-3.5" />
        </span>
        <span aria-hidden className={`${SQUARE} bg-slate-100`}>
          <History className="size-3.5" />
        </span>
        <span aria-hidden className={`${SQUARE} bg-slate-100`}>
          <Printer className="size-3.5" />
        </span>
      </div>
    </article>
  );
}
