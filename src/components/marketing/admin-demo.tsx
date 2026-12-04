/* eslint-disable @next/next/no-img-element */
"use client";

/**
 * Réplica da tela de Pedidos do painel real (menu, barra de cima, ferramentas e quadro), com as mesmas classes. É
 * desenhada no tamanho de um monitor e reduzida para caber na página, então as proporções são as do sistema. Loja,
 * pessoa e pedidos são fictícios.
 */
import {
  AlertTriangle,
  BellOff,
  Bike,
  ExternalLink,
  Flame,
  Headset,
  History,
  Inbox,
  LogOut,
  MapPinned,
  Megaphone,
  Package,
  Plus,
  Printer,
  RotateCcw,
  Rows3,
  Search,
  Settings,
  ShoppingBag,
  Star,
  Ticket,
  Truck,
  Users,
  UtensilsCrossed,
  Wallet,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { NAV_SECTIONS } from "@/core/admin/nav";
import { advanceCard, columnCards, columnTotalCents, DEMO_COLUMNS, DEMO_FILTERS, INITIAL_PIPELINE, receiveCard, type DemoFilter } from "@/core/platform-site/demo-pipeline";
import { formatCents } from "@/core/platform-site/money-input";
import { BOARD_DEMO } from "@/data/marketing-content";

import { DemoOrderCard } from "./demo-order-card";

const NEXT_ORDER_MS = 2500;
/** Tamanho em que a tela é desenhada antes de reduzir. */
const WIDTH = 1640;
const HEIGHT = 910;
/** Abaixo disso o texto some: no celular a tela rola para o lado. */
const MIN_SCALE = 0.5;
const SIDEBAR_WIDTH = 240;

/* Mesmos ícones do menu do painel; em Fidelidade, o de pontos. */
const ICONS: Record<string, LucideIcon> = {
  pedidos: ShoppingBag,
  cardapio: UtensilsCrossed,
  despacho: Bike,
  marketing: Megaphone,
  milhas: Star,
  cupons: Ticket,
  financeiro: Wallet,
  entregadores: Truck,
  estoque: Package,
  clientes: Users,
  entregas: MapPinned,
  falhas: AlertTriangle,
  config: Settings,
};

/* Itens e rótulos vêm do próprio painel (o salão fica de fora, como em uma loja de delivery). */
const SECTIONS = NAV_SECTIONS.map((section) => ({ title: section.title, items: section.items.filter((item) => item.id in ICONS) }));

const COLUMN_STYLE = [
  { accent: "border-t-sky-500", badge: "bg-sky-100 text-sky-800", icon: Inbox },
  { accent: "border-t-amber-500", badge: "bg-amber-100 text-amber-800", icon: Flame },
  { accent: "border-t-violet-500", badge: "bg-violet-100 text-violet-800", icon: Bike },
];

const TOOL = "inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700";

/** Desenha o conteúdo em WIDTH x HEIGHT e reduz até a largura disponível. */
function Scaled({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.62);
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    let first = true;
    const observer = new ResizeObserver(([entry]) => {
      const next = Math.max(MIN_SCALE, entry.contentRect.width / WIDTH);
      setScale(next);
      /* Na tela pequena começa pelo quadro de pedidos; o menu fica a um arrasto para o lado. */
      if (first && next === MIN_SCALE) requestAnimationFrame(() => (box.scrollLeft = SIDEBAR_WIDTH * next));
      first = false;
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} className="w-full overflow-x-auto overflow-y-hidden">
      <div className="overflow-hidden" style={{ width: WIDTH * scale, height: HEIGHT * scale }}>
        <div className="origin-top-left" style={{ width: WIDTH, height: HEIGHT, transform: `scale(${scale})` }}>
          {children}
        </div>
      </div>
    </div>
  );
}

function Toggle({ on = false }: { on?: boolean }) {
  return (
    <span aria-hidden className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 ${on ? "justify-end bg-emerald-500" : "justify-start bg-slate-200"}`}>
      <i className="size-5 rounded-full bg-white shadow" />
    </span>
  );
}

function Sidebar() {
  return (
    <aside className="flex w-60 shrink-0 flex-col bg-[#121417] text-white">
      <div className="flex h-16 shrink-0 items-center border-b border-white/10 px-5">
        <img src="/brasko/brasko-horizontal-negativo.webp" alt="" className="h-8 w-auto" />
      </div>
      <div className="mx-3 mt-3 flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-2.5">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#FF5A1F] text-base font-extrabold">S</span>
        <span className="leading-tight">
          <span className="block text-sm font-bold">Sua Loja</span>
          <span className="flex items-center gap-1.5 text-xs text-slate-400">
            <i className="size-2 rounded-full bg-emerald-500" /> Aberta
          </span>
        </span>
      </div>
      <div className="flex-1 space-y-6 overflow-hidden px-3 py-4" aria-label="Menu do painel (demonstração)" role="group">
        {SECTIONS.map((section) => (
          <div key={section.title}>
            <p className="px-3 pb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">{section.title}</p>
            <ul className="space-y-1">
              {section.items.map((item) => {
                const Icon = ICONS[item.id];
                return (
                  <li key={item.id} className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold ${item.id === "pedidos" ? "bg-[#FF5A1F] text-white" : "text-slate-300"}`}>
                    <Icon aria-hidden className="size-[18px] shrink-0" />
                    <span>{item.label}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      <div className="flex shrink-0 items-center gap-3 border-t border-white/10 p-4">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-white/10 text-sm font-bold">A</span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate text-sm font-semibold">Ana Souza</span>
          <span className="block text-xs text-slate-400">Proprietário</span>
        </span>
        <LogOut aria-hidden className="size-4 text-slate-300" />
      </div>
    </aside>
  );
}

function Topbar() {
  return (
    <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200/80 bg-white px-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Operação</p>
        <p className="font-display text-lg font-bold leading-tight">Pedidos</p>
      </div>
      <div className="flex items-center gap-3">
        <span className="flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1">
          <i className="size-2.5 rounded-full bg-emerald-500" />
          <span className="text-sm font-extrabold text-emerald-700">Loja Aberta</span>
          <Toggle on />
        </span>
        <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700">Manual</span>
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600">
          <RotateCcw aria-hidden className="size-3.5" /> Voltar ao automático
        </span>
        <span className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-sm font-semibold text-slate-700">
          <ExternalLink aria-hidden className="size-4" /> Ver cardápio
        </span>
      </div>
    </div>
  );
}

/** Painel de Pedidos: dá para filtrar por tipo e avançar os pedidos. */
export function AdminDemo() {
  const [state, setState] = useState(INITIAL_PIPELINE);
  const [filter, setFilter] = useState<DemoFilter>("Todos");
  const waitingForOrder = columnCards(state, 0).length === 0;

  useEffect(() => {
    if (!waitingForOrder) return;
    const timer = window.setTimeout(() => setState(receiveCard), NEXT_ORDER_MS);
    return () => window.clearTimeout(timer);
  }, [waitingForOrder]);

  return (
    <div className="min-w-0 overflow-hidden rounded-3xl border border-zinc-200 bg-white text-left shadow-2xl shadow-zinc-900/10">
      <div className="flex items-center gap-2 border-b border-zinc-200 bg-zinc-50 px-4 py-2.5">
        <span aria-hidden className="flex gap-1.5">
          <i className="size-2.5 rounded-full bg-zinc-300" />
          <i className="size-2.5 rounded-full bg-zinc-300" />
          <i className="size-2.5 rounded-full bg-zinc-300" />
        </span>
        <span className="min-w-0 truncate text-[11px] text-zinc-500">{BOARD_DEMO.address}</span>
      </div>
      <Scaled>
        <div className="flex h-full bg-[#F8FAFC] text-slate-900">
          <Sidebar />
          <div className="flex min-w-0 flex-1 flex-col">
            <Topbar />
            <div className="flex min-h-0 flex-1 flex-col gap-3 px-12 py-3">
              <div className="flex shrink-0 items-center gap-2">
                <span className="flex h-10 w-60 items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 text-sm text-slate-400">
                  <Search aria-hidden className="size-4" /> Buscar #número ou nome...
                </span>
                <div role="group" aria-label="Filtrar por tipo" className="flex rounded-xl border border-slate-200 bg-white p-1">
                  {DEMO_FILTERS.map((option) => (
                    <button key={option} type="button" aria-pressed={filter === option} onClick={() => setFilter(option)} className={`rounded-lg px-3 py-1 text-sm font-bold ${filter === option ? "bg-[#0B131E] text-white" : "text-slate-600 hover:bg-slate-100"}`}>
                      {option}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className={TOOL}>
                  <Rows3 aria-hidden className="size-4" /> Modo Compacto
                </span>
                <span className={`${TOOL} gap-2`}>
                  <Zap aria-hidden className="size-4 text-[#FF5A1F]" /> Aceite Automático <Toggle />
                </span>
                <span className={TOOL}>
                  <BellOff aria-hidden className="size-4" /> Ativar Som
                </span>
                <span className={TOOL}>
                  <Printer aria-hidden className="size-4" /> Impressão auto.
                </span>
                <span className={TOOL}>
                  <History aria-hidden className="size-4" /> Histórico Hoje
                  <span aria-live="polite" className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold tabular-nums text-slate-600">
                    {state.history}
                  </span>
                </span>
                <span className={TOOL}>
                  <Headset aria-hidden className="size-4" /> WhatsApp
                </span>
                <span className={TOOL}>
                  <i className="size-2 rounded-full bg-slate-400" />
                  <Wallet aria-hidden className="size-4" /> Caixa
                </span>
                <span className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#FF5A1F] px-5 text-sm font-semibold text-white">
                  <Plus aria-hidden className="size-4" /> Novo Pedido
                </span>
              </div>
              <div className="grid min-h-0 flex-1 grid-cols-3 grid-rows-[minmax(0,1fr)] gap-3">
                {DEMO_COLUMNS.map((column, index) => {
                  const cards = columnCards(state, index, filter);
                  const style = COLUMN_STYLE[index];
                  const EmptyIcon = style.icon;
                  return (
                    <section key={column.title} className="flex min-h-0 min-w-0 flex-col gap-2">
                      <div className={`flex items-center justify-between rounded-xl border border-t-4 border-slate-200/90 bg-white px-3 py-2 text-base font-extrabold shadow-sm ${style.accent}`}>
                        <span className="font-display">{column.title}</span>
                        <span className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold tabular-nums text-slate-600">{formatCents(columnTotalCents(cards))}</span>
                          <span className={`rounded-full px-2.5 py-0.5 text-sm tabular-nums ${style.badge}`}>{cards.length}</span>
                        </span>
                      </div>
                      {cards.length ? (
                        <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-1 [scrollbar-color:#cbd5e1_transparent] [scrollbar-width:thin]">
                          {cards.map((card) => (
                            <DemoOrderCard key={card.number} card={card} onAdvance={() => setState((st) => advanceCard(st, card.number))} />
                          ))}
                        </div>
                      ) : (
                        <div className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-200 bg-white/50 p-6 text-center">
                          <EmptyIcon aria-hidden className="size-7 text-slate-300" />
                          <p className="text-sm font-medium text-slate-500">{column.empty}</p>
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </Scaled>
    </div>
  );
}
