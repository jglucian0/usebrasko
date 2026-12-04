/* eslint-disable @next/next/no-img-element */
/**
 * Telas do sistema reproduzidas em HTML, com as cores e a estrutura das telas reais (vitrine, WhatsApp, /links, cozinha,
 * comanda, apps do garçom e do entregador, saldo do cliente, origem das vendas e DRE). Dados sempre fictícios.
 */
import { Bike, Instagram, MapPin, MessageCircle, Navigation, Plus, QrCode, ScanLine, UtensilsCrossed } from "lucide-react";
import type { ReactNode } from "react";

import { formatCents } from "@/core/platform-site/money-input";
import { DEMO_ATTENDANT, DEMO_DRE, DEMO_LOYALTY, DEMO_PRODUCT, DEMO_SOURCES, DEMO_STOPS, DEMO_STORE_URL, DEMO_TICKET, MALU_FACE, type DemoMessage } from "@/data/marketing-demo";

export function Phone({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`overflow-hidden rounded-[2rem] border-[6px] border-[#1b1e26] bg-white text-left text-zinc-950 shadow-2xl shadow-black/40 ${className}`}>
      <div aria-hidden className="flex justify-center bg-[#1b1e26] pb-1.5">
        <i className="h-1 w-14 rounded-full bg-white/15" />
      </div>
      {children}
    </div>
  );
}

/** Hambúrguer ilustrado em camadas: nenhuma foto de loja real. */
export function BurgerArt({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 120" aria-hidden preserveAspectRatio="xMidYMid slice" className={className}>
      <rect width="200" height="120" fill="#2a1409" />
      <ellipse cx="100" cy="112" rx="70" ry="8" fill="#000" opacity=".45" />
      <path d="M48 52c0-24 23-36 52-36s52 12 52 36z" fill="#d9822b" />
      <path d="M58 40c6-12 22-18 42-18" stroke="#f6b55b" strokeWidth="4" strokeLinecap="round" fill="none" />
      <g fill="#fbe3b0">
        <ellipse cx="84" cy="30" rx="3" ry="1.6" />
        <ellipse cx="105" cy="25" rx="3" ry="1.6" />
        <ellipse cx="122" cy="34" rx="3" ry="1.6" />
      </g>
      <path d="M44 55q10 9 20 1t20 0 20 0 20 0 20 0 12-1v6H44z" fill="#4d9a3a" />
      <rect x="46" y="60" width="108" height="13" rx="6" fill="#4a2110" />
      <path d="M46 70h108l-8 8-10-5-12 12-10-12H62l-8 8z" fill="#f9b21d" />
      <rect x="46" y="80" width="108" height="12" rx="6" fill="#5b2a14" />
      <path d="M48 93h104c0 11-9 17-21 17H69c-12 0-21-6-21-17z" fill="#cf7626" />
    </svg>
  );
}

export function WhatsAppScreen({ messages, className = "" }: { messages: DemoMessage[]; className?: string }) {
  return (
    <div className="text-zinc-900">
      <div className="flex items-center gap-2 bg-[#075E54] px-3 py-2.5 text-white">
        <img src={MALU_FACE} alt="" className="size-8 shrink-0 rounded-full object-cover" />
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-xs font-bold">Sua Loja</span>
          <span className="block text-[9px] text-white/70">{DEMO_ATTENDANT} • online</span>
        </span>
      </div>
      <div className={`flex flex-col gap-2 bg-[#E5DDD5] p-2.5 ${className}`}>
        {messages.map((message) =>
          message.from === "notice" ? (
            <p key={message.text} className="brasko-in self-center rounded-md bg-amber-100 px-2 py-1 text-center text-[10px] font-semibold text-amber-900">
              {message.text}
            </p>
          ) : (
            <div key={message.text} className={`brasko-in max-w-[92%] overflow-hidden rounded-lg text-[11px] leading-snug shadow-sm ${message.from === "customer" ? "self-end rounded-tr-none bg-[#D9FDD3]" : "self-start rounded-tl-none bg-white"}`}>
              <p className="px-2.5 py-2">{message.text}</p>
              {message.button ? <p className="border-t border-zinc-100 py-2 text-center font-bold text-sky-600">{message.button}</p> : null}
            </div>
          ),
        )}
      </div>
    </div>
  );
}

/** Página /links, como a real: fundo escuro com brilho na cor da loja. */
export function LinksScreen() {
  const color = "#F59E0B";
  const links = [
    { label: "Fazer pedido", icon: UtensilsCrossed },
    { label: "WhatsApp", icon: MessageCircle },
    { label: "Como chegar", icon: MapPin },
    { label: "Instagram", icon: Instagram },
  ];
  return (
    <div className="flex h-full flex-col items-center gap-1.5 bg-[#0B0F17] px-2.5 py-4 text-center text-slate-100" style={{ backgroundImage: `radial-gradient(circle at 50% 10%, ${color}40, transparent 55%)` }}>
      <span className="grid size-10 place-items-center rounded-xl text-base font-extrabold text-zinc-950" style={{ backgroundColor: color }}>S</span>
      <p className="text-xs font-extrabold">Sua Loja</p>
      <p className="mb-1 text-[9px]" style={{ color }}>/links</p>
      {links.map(({ label, icon: Icon }, i) => (
        <p key={label} className="flex w-full items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.05] px-2 py-2 text-[10px] font-semibold" style={i === 0 ? { backgroundColor: color, borderColor: color, color: "#09090b" } : undefined}>
          <Icon aria-hidden className="size-3.5 shrink-0" />
          {label}
        </p>
      ))}
    </div>
  );
}

export function BrandScreen() {
  return (
    <div className="grid grid-cols-[1.3fr_1fr] overflow-hidden rounded-xl border border-zinc-200">
      <div className="bg-[#F4F6F9] text-[#0A2540]">
        <p className="truncate bg-[#071329] px-2.5 py-2 text-[10px] font-extrabold text-white">Sua Loja</p>
        <BurgerArt className="h-24 w-full" />
        <div className="space-y-1 p-2.5">
          <p className="text-[11px] font-extrabold leading-tight">{DEMO_PRODUCT.name}</p>
          <p className="text-sm font-extrabold">{formatCents(DEMO_PRODUCT.priceCents)}</p>
          <p className="truncate text-[9px] text-[#475569]">{DEMO_STORE_URL}/cardapio</p>
        </div>
      </div>
      <LinksScreen />
    </div>
  );
}

/** App do garçom, escuro como o real. */
export function WaiterScreen() {
  return (
    <div className="space-y-2 rounded-xl bg-[#0C0E11] p-3 text-white">
      <p className="text-[11px] font-extrabold">Olá, Ana</p>
      <ul className="grid grid-cols-3 gap-1.5 text-[10px]">
        <li className="rounded-lg border border-emerald-400/40 bg-emerald-500/10 p-2">
          <span className="block text-base font-extrabold">1</span>Livre
        </li>
        <li className="rounded-lg border border-[#FF7A45]/50 bg-[#FF5A1F]/10 p-2 ring-2 ring-[#FF7A45]">
          <span className="block text-base font-extrabold">4</span>Ocupada
        </li>
        <li className="rounded-lg border border-sky-400/40 bg-sky-500/10 p-2">
          <span className="block text-base font-extrabold">5</span>Limpar
        </li>
      </ul>
      <p className="rounded-lg border border-amber-400/40 bg-amber-400/10 px-2.5 py-2 text-[10px] font-bold text-amber-200">Mesa 4 • Conta pedida às 20:41</p>
      <p className="flex h-9 items-center justify-center gap-1.5 rounded-xl bg-[#FF5A1F] text-xs font-extrabold">
        <Plus aria-hidden className="size-4" /> Lançar pedido
      </p>
    </div>
  );
}

/** O que o cliente vê ao ler o QR Code da mesa. */
export function TableQrScreen() {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-zinc-200 bg-white p-3 text-zinc-950">
      <QrCode aria-hidden className="size-14 shrink-0" strokeWidth={1.4} />
      <div className="min-w-0 text-[11px]">
        <p className="text-sm font-extrabold">Mesa 4</p>
        <p className="text-zinc-500">Pedir • Chamar garçom • Pedir a conta</p>
      </div>
    </div>
  );
}

export function KitchenScreen() {
  const orders = [
    { number: 1048, label: "WhatsApp • Malu", status: "Recebidos", tone: "border-t-sky-500" },
    { number: 1047, label: "Mesa 04", status: "Em Preparo", tone: "border-t-amber-500" },
  ];
  return (
    <ul className="grid grid-cols-2 gap-2">
      {orders.map((o) => (
        <li key={o.number} className={`rounded-lg border border-t-[3px] border-slate-200 bg-white p-2 text-[10px] text-slate-900 ${o.tone}`}>
          <p className="font-extrabold">{o.status}</p>
          <p className="mt-1 text-xs font-extrabold">#{o.number}</p>
          <p className="truncate text-slate-500">{o.label}</p>
        </li>
      ))}
    </ul>
  );
}

/** Comanda térmica. */
export function TicketScreen() {
  return (
    <div className="mx-auto w-full max-w-56 rounded-md border border-dashed border-zinc-300 bg-white p-3 font-mono text-[11px] leading-relaxed text-zinc-900">
      <p className="text-center text-sm font-bold">SUA LOJA</p>
      <p className="mt-1 bg-zinc-950 text-center font-bold text-white">{DEMO_TICKET.table}</p>
      <p className="mt-2 font-bold">PEDIDO #{DEMO_TICKET.number}</p>
      <ul className="mt-1 border-t border-dashed border-zinc-300 pt-1">
        {DEMO_TICKET.items.map((item) => (
          <li key={item} className="whitespace-pre-wrap">
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** App do entregador, escuro como o real. */
export function CourierScreen() {
  return (
    <div className="space-y-2 rounded-xl bg-[#0C0E11] p-3 text-white">
      <p className="flex items-center justify-between text-[11px] font-extrabold">
        <span className="flex items-center gap-1.5">
          <Bike aria-hidden className="size-4" /> Minhas entregas
        </span>
        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-300">ONLINE</span>
      </p>
      <ol className="space-y-1.5">
        {DEMO_STOPS.map((stop, i) => (
          <li key={stop.number} className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 p-2 text-[10px]">
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[#FF5A1F] font-extrabold">{i + 1}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-bold">
                #{stop.number} • {stop.address}
              </span>
              <span className="text-zinc-400">{stop.charge}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="grid grid-cols-2 gap-1.5 text-[11px] font-extrabold">
        <span className="flex h-9 items-center justify-center gap-1.5 rounded-xl border border-white/20">
          <ScanLine aria-hidden className="size-4" /> Bipar comanda
        </span>
        <span className="flex h-9 items-center justify-center gap-1.5 rounded-xl bg-[#FF5A1F]">
          <Navigation aria-hidden className="size-4" /> Abrir rota
        </span>
      </p>
    </div>
  );
}

/** Resumo da DRE do mês. */
export function FinanceScreen() {
  const result = DEMO_DRE.reduce((sum, line) => sum + line.cents, 0);
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 text-slate-900">
      <p className="text-[11px] font-bold">DRE do mês • competência</p>
      <table className="mt-2 w-full text-[11px]">
        <tbody className="divide-y divide-slate-100">
          {DEMO_DRE.map((line) => (
            <tr key={line.label}>
              <th scope="row" className="py-1.5 text-left font-medium text-slate-600">
                {line.label}
              </th>
              <td className="py-1.5 text-right font-mono">{formatCents(line.cents)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 flex justify-between rounded-lg bg-emerald-50 px-2.5 py-2 text-xs font-extrabold text-emerald-800">
        <span>Resultado</span>
        <span className="font-mono">{formatCents(result)}</span>
      </p>
    </div>
  );
}

/** Saldo do cliente na loja, com o resgate por desconto. */
export function LoyaltyScreen() {
  const { balance, unit, discountCents, perReal } = DEMO_LOYALTY;
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-3 text-zinc-950">
      <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">Seu saldo</p>
      <p className="text-2xl font-extrabold">
        {balance} <span className="text-xs font-semibold text-zinc-500">{unit}</span>
      </p>
      <p className="text-[10px] text-zinc-500">
        Você ganha {perReal} ponto a cada R$ 1,00 em produtos.
      </p>
      <p className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-emerald-50 px-2.5 py-2 text-[11px] font-bold text-emerald-800">
        = {formatCents(discountCents)} de desconto
        <span className="rounded-md bg-emerald-600 px-2 py-1 text-[10px] text-white">Trocar por desconto</span>
      </p>
    </div>
  );
}

export function SourcesScreen() {
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white p-3 text-slate-900">
      <p className="text-[11px] font-bold">Origem das vendas (últimos 30 dias)</p>
      <table className="mt-2 w-full text-left text-[10px]">
        <thead className="uppercase text-slate-500">
          <tr>
            <th className="py-1">Origem</th>
            <th className="py-1 text-right">Pedidos</th>
            <th className="py-1 text-right">Vendas</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {DEMO_SOURCES.map((row) => (
            <tr key={row.source}>
              <td className="py-1.5 font-semibold">{row.source}</td>
              <td className="py-1.5 text-right">{row.orders}</td>
              <td className="py-1.5 text-right">{formatCents(row.revenueCents)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
