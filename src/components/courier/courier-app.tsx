"use client";

import { AlertTriangle, ArrowDown, ArrowUp, Banknote, Bike, CheckCircle2, CreditCard, LogOut, MessageCircle, MoreHorizontal, Navigation, Phone, ScanLine, WifiOff } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";

import { claimDelivery, claimDeliveryByCode, completeDelivery, logoutCourier, releaseDelivery, reportDeliveryIssue, setCourierShift } from "@/actions/courier";
import { detectBagAlerts } from "@/core/courier/bag";
import { DELIVERY_ISSUE_LABELS, DELIVERY_ISSUE_REASONS, type DeliveryIssueReason } from "@/core/courier/issues";
import { summarizePayment } from "@/core/courier/payment-display";
import { approxDistanceFromStoreKm, moveStop, stopBadge } from "@/core/courier/route";
import type { CourierBoard } from "@/infra/db/courier-orders";
import type { CourierOrderView } from "@/lib/courier-order";
import { cn, formatCents, whatsappLink } from "@/lib/utils";

import { ConfirmSheet } from "./confirm-sheet";
import { CourierScan } from "./courier-scan";
import { RoutePanel, sortStops } from "./courier-route-panel";
import { useCourierPush } from "./courier-push-toggle";
import { CourierSettlementTab } from "./courier-settlement-tab";
import { SwipeToConfirm } from "./swipe-to-confirm";

const POLL_MS = 6_000;
/** Loja fechada (o servidor respondeu "fora do expediente"): consulta bem mais espaçada, só para perceber a abertura. */
const CLOSED_POLL_MS = 60_000;

/** Bipe curto (Web Audio): chama a atenção sem arquivo de áudio. O contexto só toca depois de um toque do usuário. */
function beep(ctx: AudioContext | null) {
  if (!ctx) return;
  try {
    void ctx.resume();
    [0, 0.28].forEach((offset) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      gain.gain.value = 0.25;
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + offset);
      osc.stop(ctx.currentTime + offset + 0.2);
    });
  } catch {
    /* sem áudio neste aparelho */
  }
}

function minutesSince(iso: string, now: number): number {
  return Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000));
}

const btn = "flex h-12 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold transition active:scale-[0.98] disabled:opacity-50";
const iconBtn = "flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/5 text-white/90 transition active:scale-95";

function PaymentBlock({ order }: { order: CourierOrderView }) {
  const s = summarizePayment(order.payment);
  if (s.kind === "paid") {
    return (
      <div className="flex items-center gap-2 rounded-xl bg-emerald-500/10 px-3 py-2.5 text-sm font-semibold text-emerald-200">
        <CheckCircle2 className="h-4 w-4 shrink-0" /> {s.title}
      </div>
    );
  }
  return (
    <div className="rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2.5">
      <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#F59E0B]">
        {s.cash ? <Banknote className="h-3.5 w-3.5" /> : <CreditCard className="h-3.5 w-3.5" />} Cobrar na entrega
      </p>
      <p className="text-3xl font-black leading-tight text-white">{formatCents(s.cents)}</p>
      <p className="text-sm font-semibold text-white/80">
        {s.method}
        {s.detail ? ` • ${s.detail}` : ""}
      </p>
    </div>
  );
}

function DeliveryCard({
  order,
  now,
  pending,
  stop,
  stopCount,
  origin,
  onMove,
  onClaim,
  onRelease,
  onComplete,
  onIssue,
}: {
  order: CourierOrderView;
  now: number;
  pending: boolean;
  /** Posição na rota da saída (só nas entregas dele quando há 2 ou mais). */
  stop: number | null;
  stopCount: number;
  origin: { lat: number; lon: number };
  onMove: (dir: -1 | 1) => void;
  onClaim: () => void;
  onRelease: () => void;
  onComplete: () => void;
  onIssue: (reason: DeliveryIssueReason) => void;
}) {
  const [sheet, setSheet] = useState<"menu" | "release" | "issue" | "route" | null>(null);
  const a = order.address;
  const waiting = minutesSince(order.readySince, now);
  const waitLabel = waiting < 1 ? "agora" : `há ${waiting} min`;
  const bag = detectBagAlerts(order.items, order.obs);
  const distanceKm = approxDistanceFromStoreKm(origin, order.lat, order.lon);
  const pay = summarizePayment(order.payment);
  const phoneDigits = order.customerPhone.replace(/\D/g, "");

  if (!order.mine) {
    return (
      <article className="space-y-3 rounded-2xl border border-white/10 bg-[#0F1A2E] p-4">
        <header className="flex items-center justify-between gap-3">
          <p className="text-lg font-black">#{order.orderNumber}</p>
          <span className="text-xs font-semibold text-white/60">{waitLabel}</span>
        </header>
        {order.issue ? (
          <p className="flex items-center gap-2 rounded-xl bg-red-500/10 p-2.5 text-sm font-semibold text-red-200">
            <AlertTriangle className="h-4 w-4 shrink-0" /> Voltou à fila: {order.issue}
          </p>
        ) : null}
        {a ? (
          <div className="space-y-0.5">
            {a.neighborhood ? <p className="text-xl font-black text-[#F59E0B]">{a.neighborhood}</p> : null}
            <p className="text-base font-semibold [overflow-wrap:anywhere]">{a.line}</p>
          </div>
        ) : null}
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-white/70">
          {distanceKm !== null ? <span>~{distanceKm.toFixed(1).replace(".", ",")} km da loja</span> : null}
          <span className="font-semibold text-white/90">{pay.short}</span>
        </p>
        <button type="button" disabled={pending} onClick={onClaim} className={cn(btn, "h-14 w-full bg-[#F59E0B] text-base text-[#0A2540]")}>
          <Bike className="h-5 w-5" /> Aceitar entrega
        </button>
      </article>
    );
  }

  return (
    <article className="rounded-2xl border border-white/10 bg-[#0F1A2E] p-4">
      <div className="space-y-4">
        <header className="flex items-center gap-2">
          <p className="text-xl font-black">#{order.orderNumber}</p>
          {stop ? <span className="rounded-full bg-white/10 px-2 py-0.5 text-xs font-bold text-white/80">{stopBadge(stop)}</span> : null}
          <span className="text-xs font-semibold text-white/60">{waitLabel}</span>
          <div className="ml-auto flex items-center gap-1">
            {stop ? (
              <>
                <button type="button" disabled={stop === 1} onClick={() => onMove(-1)} aria-label="Subir parada" className="flex h-9 w-9 items-center justify-center rounded-lg text-white/70 disabled:opacity-25">
                  <ArrowUp className="h-4 w-4" />
                </button>
                <button type="button" disabled={stop === stopCount} onClick={() => onMove(1)} aria-label="Descer parada" className="flex h-9 w-9 items-center justify-center rounded-lg text-white/70 disabled:opacity-25">
                  <ArrowDown className="h-4 w-4" />
                </button>
              </>
            ) : null}
            <button type="button" onClick={() => setSheet("menu")} aria-label="Mais opções" className="flex h-9 w-9 items-center justify-center rounded-lg text-white/80">
              <MoreHorizontal className="h-5 w-5" />
            </button>
          </div>
        </header>

        {a ? (
          <div className="space-y-1">
            <p className="text-lg font-bold leading-snug [overflow-wrap:anywhere]">{a.line}</p>
            {a.neighborhood ? <p className="text-sm font-semibold text-white/70">{a.neighborhood}</p> : null}
            {a.complement ? <p className="text-sm text-white/70">Compl.: {a.complement}</p> : null}
            {a.reference ? <p className="text-sm text-white/70">Ref.: {a.reference}</p> : null}
            {order.mapsUrl || order.wazeUrl ? (
              <button type="button" onClick={() => setSheet("route")} className={cn(btn, "mt-2 h-12 w-full bg-[#F59E0B] text-[#0A2540]")}>
                <Navigation className="h-4 w-4" /> Ir para o endereço
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="flex items-center gap-2 border-t border-white/10 pt-3">
          <p className="min-w-0 flex-1 truncate text-sm font-bold">{order.customerName}</p>
          <a href={`tel:${phoneDigits}`} aria-label="Ligar para o cliente" className={iconBtn}>
            <Phone className="h-4 w-4" />
          </a>
          <a
            href={whatsappLink(`55${phoneDigits}`, `Olá, sou o entregador do Passaporte Burguer e cheguei com seu pedido! (#${order.orderNumber})`)}
            target="_blank"
            rel="noreferrer"
            aria-label="Chamar o cliente no WhatsApp"
            className={iconBtn}
          >
            <MessageCircle className="h-4 w-4" />
          </a>
        </div>

        <PaymentBlock order={order} />

        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-white/60">Sacola ({order.items.reduce((sum, i) => sum + i.quantity, 0)} itens)</h3>
            {bag.label ? <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-white/80">{bag.label.replace(/ • Conferir$/, "")}</span> : null}
          </div>
          <ul className="space-y-1 text-sm">
            {order.items.map((i, idx) => (
              <li key={`${i.name}-${idx}`}>
                <p className="font-semibold">
                  {i.quantity}x {i.name}
                </p>
                {i.addons.map((x) => (
                  <p key={x} className="pl-4 text-white/60">
                    + {x}
                  </p>
                ))}
              </li>
            ))}
          </ul>
          {order.obs ? <p className="rounded-lg bg-white/5 px-3 py-2 text-sm text-white/80">Obs: {order.obs}</p> : null}
        </section>
      </div>

      {/* Zona do polegar: fica grudada na base da tela enquanto o card está visível. */}
      <div className="sticky bottom-0 z-20 -mx-4 -mb-4 mt-4 rounded-b-2xl border-t border-white/10 bg-[#0F1A2E] px-4 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-3">
        <SwipeToConfirm label={pay.kind === "paid" ? "Deslize para finalizar entrega" : "Deslize: recebi e entreguei"} disabled={pending} onConfirm={onComplete} />
      </div>

      {sheet === "menu" ? (
        <ConfirmSheet title={`Pedido #${order.orderNumber}`} onClose={() => setSheet(null)}>
          <div className="grid gap-2">
            <button type="button" onClick={() => setSheet("release")} className={cn(btn, "justify-start bg-white/10 text-white")}>
              Devolver pedido para a fila
            </button>
            <button type="button" onClick={() => setSheet("issue")} className={cn(btn, "justify-start bg-white/10 text-red-200")}>
              <AlertTriangle className="h-4 w-4" /> Reportar problema na entrega
            </button>
            <button type="button" onClick={() => setSheet(null)} className={cn(btn, "bg-transparent text-white/70")}>
              Fechar
            </button>
          </div>
        </ConfirmSheet>
      ) : null}
      {sheet === "route" ? (
        <ConfirmSheet title="Abrir rota em" onClose={() => setSheet(null)}>
          <div className="grid gap-2">
            {order.mapsUrl ? (
              <a href={order.mapsUrl} target="_blank" rel="noreferrer" onClick={() => setSheet(null)} className={cn(btn, "justify-start bg-white/10 text-white")}>
                <Navigation className="h-4 w-4" /> Google Maps
              </a>
            ) : null}
            {order.wazeUrl ? (
              <a href={order.wazeUrl} target="_blank" rel="noreferrer" onClick={() => setSheet(null)} className={cn(btn, "justify-start bg-white/10 text-white")}>
                <Navigation className="h-4 w-4" /> Waze
              </a>
            ) : null}
            <button type="button" onClick={() => setSheet(null)} className={cn(btn, "bg-transparent text-white/70")}>
              Fechar
            </button>
          </div>
        </ConfirmSheet>
      ) : null}
      {sheet === "release" ? (
        <ConfirmSheet title="Devolver esta entrega à fila?" onClose={() => setSheet(null)}>
          <p className="text-sm text-white/70">Outro entregador poderá pegar o pedido #{order.orderNumber}.</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setSheet(null)} className={cn(btn, "bg-white/10")}>
              Voltar
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setSheet(null);
                onRelease();
              }}
              className={cn(btn, "bg-red-500 text-white")}
            >
              Devolver
            </button>
          </div>
        </ConfirmSheet>
      ) : null}
      {sheet === "issue" ? (
        <ConfirmSheet title="O que aconteceu?" onClose={() => setSheet(null)}>
          <p className="text-sm text-white/70">A loja será avisada e a entrega volta à fila.</p>
          <div className="grid gap-2">
            {DELIVERY_ISSUE_REASONS.map((reason) => (
              <button
                key={reason}
                type="button"
                disabled={pending}
                onClick={() => {
                  setSheet(null);
                  onIssue(reason);
                }}
                className={cn(btn, "justify-start bg-red-500/80 text-white")}
              >
                {DELIVERY_ISSUE_LABELS[reason]}
              </button>
            ))}
            <button type="button" onClick={() => setSheet(null)} className={cn(btn, "bg-white/10")}>
              Voltar
            </button>
          </div>
        </ConfirmSheet>
      ) : null}
    </article>
  );
}

type Tab = "mine" | "available" | "settlement";

/**
 * App do entregador. Turno ONLINE/OFFLINE; mostra as entregas prontas para sair (de ninguém) e as que ele já pegou, com
 * rota multi-paradas. Só consulta o servidor com a tela visível, ONLINE (e bem espaçado se a loja está fechada): fora
 * disso o banco dorme. Avisa com som + vibração quando chega entrega para ele; mantém a tela acesa durante a rota.
 */
export function CourierApp({ name, initial, initialOnline, pushKey, origin }: { name: string; initial: CourierBoard; initialOnline: boolean; pushKey: string | null; origin: { lat: number; lon: number } }) {
  const [board, setBoard] = useState(initial);
  const [tab, setTab] = useState<Tab>(initial.orders.some((o) => o.mine) ? "mine" : "available");
  const [shift, setShift] = useState(initialOnline);
  const [connected, setConnected] = useState(true);
  const [storeClosed, setStoreClosed] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [manualOrder, setManualOrder] = useState<string[] | null>(null);
  const [isPending, startTransition] = useTransition();
  const push = useCourierPush(pushKey);
  const signatureRef = useRef(initial.signature);
  const seenRef = useRef(new Set(initial.orders.map((o) => o.id)));
  const audioRef = useRef<AudioContext | null>(null);

  /** O som só é liberado pelo navegador depois de um toque: criamos o contexto no primeiro toque. */
  const unlockAudio = useCallback(() => {
    if (audioRef.current) return;
    try {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctx) audioRef.current = new Ctx();
    } catch {
      /* sem áudio */
    }
  }, []);

  const refresh = useCallback(async (force = false) => {
    try {
      const res = await fetch(`/api/courier/orders${force || !signatureRef.current ? "" : `?sig=${signatureRef.current}`}`, { cache: "no-store" });
      if (res.status === 401) {
        window.location.href = "/entregador/login";
        return;
      }
      if (!res.ok) throw new Error("fetch failed");
      const data = (await res.json()) as (CourierBoard & { unchanged?: undefined; skipped?: undefined }) | { unchanged: true } | { skipped: true };
      setConnected(true);
      setNow(Date.now());
      if ("skipped" in data && data.skipped) {
        setStoreClosed(true);
        return;
      }
      setStoreClosed(false);
      if ("unchanged" in data && data.unchanged) return;
      const next = data as CourierBoard;
      signatureRef.current = next.signature;
      // Alerta: entrega nova que apareceu para ele (disponível ou atribuída pelo painel).
      const fresh = next.orders.filter((o) => !seenRef.current.has(o.id));
      for (const o of next.orders) seenRef.current.add(o.id);
      if (fresh.length > 0) {
        try {
          navigator.vibrate?.([250, 120, 250, 120, 400]);
        } catch {
          /* sem vibração neste aparelho */
        }
        beep(audioRef.current);
      }
      setBoard(next);
    } catch {
      setConnected(false);
    }
  }, []);

  /* Consulta: só ONLINE e com a tela visível. Loja fechada → intervalo longo. OFFLINE → nenhuma consulta. */
  useEffect(() => {
    if (!shift) return;
    const tick = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const timer = window.setInterval(tick, storeClosed ? CLOSED_POLL_MS : POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && void refresh(true);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh, shift, storeClosed]);

  const mineOrders = board.orders.filter((o) => o.mine);
  const available = board.orders.filter((o) => !o.mine);
  const stops = sortStops(mineOrders, manualOrder, origin);
  const hasActiveRoute = shift && mineOrders.length > 0;

  /* Tela acesa só durante a rota ativa (com entregas na mão). Sem suporte ou sem permissão, segue sem. */
  useEffect(() => {
    if (!hasActiveRoute || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    const acquire = async () => {
      try {
        if (document.visibilityState === "visible" && !cancelled) {
          lock = await navigator.wakeLock.request("screen");
        }
      } catch {
        /* sem permissão: segue sem */
      }
    };
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release().catch(() => undefined);
    };
  }, [hasActiveRoute]);

  function toggleShift() {
    unlockAudio();
    const next = !shift;
    setError(null);
    // Primeiro toque em ficar ONLINE: pede a permissão de avisos (precisa estar dentro do toque).
    if (next) void push.enable();
    startTransition(async () => {
      const result = await setCourierShift({ online: next }).catch(() => null);
      if (!result?.ok) {
        setError(result?.error ?? "Sem conexão. Tente de novo.");
        return;
      }
      setShift(next);
      if (next) await refresh(true);
    });
  }

  function act(action: (input: unknown) => Promise<{ ok: boolean; error?: string }>, input: unknown, after?: () => void) {
    unlockAudio();
    setError(null);
    startTransition(async () => {
      const result = await action(input).catch(() => ({ ok: false, error: "Sem conexão. Tente de novo." }));
      if (!result.ok) setError(result.error ?? "Não foi possível concluir.");
      else after?.();
      await refresh(true);
    });
  }

  function scan(code: string) {
    setScanError(null);
    startTransition(async () => {
      const result = await claimDeliveryByCode({ code }).catch(() => null);
      if (!result) return setScanError("Sem conexão. Tente de novo.");
      if (!result.ok) return setScanError(result.error);
      setScanning(false);
      setTab("mine");
      await refresh(true);
    });
  }

  function move(id: string, dir: -1 | 1) {
    setManualOrder(moveStop(stops.map((o) => o.id), id, dir));
  }

  const list = tab === "mine" ? stops : available;

  return (
    <main className="mx-auto max-w-md space-y-3 px-4 pb-[calc(env(safe-area-inset-bottom)+2.5rem)]" onPointerDown={unlockAudio}>
      <header className="sticky top-0 z-30 -mx-4 flex h-auto items-center gap-2 border-b border-white/10 bg-[#060E1F] px-4 pb-2 pt-[calc(max(env(safe-area-inset-top),2rem)+2.375rem)]">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-extrabold">Olá, {name.split(" ")[0]}</p>
          <p className="truncate text-[11px] text-white/60">
            {board.deliveredToday} {board.deliveredToday === 1 ? "entrega hoje" : "entregas hoje"}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={shift}
          aria-label={shift ? "Online. Toque para ficar offline" : "Offline. Toque para ficar online"}
          disabled={isPending}
          onClick={toggleShift}
          className={cn(
            "flex h-9 shrink-0 items-center gap-1.5 rounded-full border pl-3 pr-1 text-xs font-bold transition active:scale-[0.98] disabled:opacity-60",
            shift ? "border-emerald-400/70 bg-emerald-500/10 text-emerald-200" : "border-white/20 bg-white/5 text-white/70",
          )}
        >
          {shift ? "Online" : "Offline"}
          <span className={cn("relative h-6 w-10 rounded-full transition", shift ? "bg-emerald-500" : "bg-white/20")}>
            <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all", shift ? "left-[1.1rem]" : "left-0.5")} />
          </span>
        </button>
        <button
          type="button"
          onClick={() => {
            unlockAudio();
            setScanError(null);
            setScanning(true);
          }}
          disabled={!shift}
          aria-label="Bipar comanda"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-white/90 disabled:opacity-40"
        >
          <ScanLine className="h-4 w-4" />
        </button>
        <form action={logoutCourier}>
          <button type="submit" aria-label="Sair" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-white/90">
            <LogOut className="h-4 w-4" />
          </button>
        </form>
      </header>

      {shift && storeClosed && tab !== "settlement" ? <p className="rounded-xl border border-white/15 bg-white/5 p-3 text-sm font-semibold text-white/80">A loja está fora do expediente (atualização automática).</p> : null}
      {shift && !connected ? (
        <p className="flex items-center gap-2 rounded-xl border border-amber-400/50 bg-amber-400/10 p-3 text-sm font-semibold text-amber-100">
          <WifiOff className="h-4 w-4" /> Sem conexão. As informações podem estar desatualizadas.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="rounded-xl border border-red-400/50 bg-red-500/10 p-3 text-sm font-semibold text-red-200">
          {error}
        </p>
      ) : null}

      <div role="tablist" className="grid grid-cols-3 gap-1 rounded-xl border border-white/10 bg-[#0F1A2E] p-1">
        {(
          [
            { id: "mine", label: `Minhas (${mineOrders.length})` },
            { id: "available", label: `Livres (${available.length})` },
            { id: "settlement", label: "Financeiro" },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn("h-11 rounded-lg text-sm font-bold transition", tab === t.id ? "bg-[#F59E0B] text-[#0A2540]" : "text-white/70")}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "settlement" ? (
        <CourierSettlementTab />
      ) : !shift ? (
        <p className="rounded-2xl border border-dashed border-white/15 p-8 text-center text-sm text-white/60">Você está OFFLINE. Fique ONLINE para ver e receber entregas.</p>
      ) : (
        <>
          {tab === "mine" ? <RoutePanel stops={stops} origin={origin} /> : null}
          {list.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-white/15 p-8 text-center text-sm text-white/60">
              {tab === "mine" ? "Você não está com nenhuma entrega agora." : "Nenhuma entrega pronta para sair. Esta tela atualiza sozinha."}
            </p>
          ) : (
            list.map((order, index) => (
              <DeliveryCard
                key={order.id}
                order={order}
                now={now}
                pending={isPending}
                stop={tab === "mine" && list.length > 1 ? index + 1 : null}
                stopCount={list.length}
                origin={origin}
                onMove={(dir) => move(order.id, dir)}
                onClaim={() => act(claimDelivery, { orderId: order.id }, () => setTab("mine"))}
                onRelease={() => act(releaseDelivery, { orderId: order.id }, () => setTab("available"))}
                onComplete={() => act(completeDelivery, { orderId: order.id })}
                onIssue={(reason) => act(reportDeliveryIssue, { orderId: order.id, reason }, () => setTab("available"))}
              />
            ))
          )}
        </>
      )}

      {scanning ? <CourierScan busy={isPending} error={scanError} onSubmit={scan} onClose={() => setScanning(false)} /> : null}
    </main>
  );
}
