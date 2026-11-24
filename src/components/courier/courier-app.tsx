"use client";

import { AlertTriangle, Banknote, Bike, CheckCircle2, ChevronDown, CreditCard, LogOut, MapPin, MessageCircle, Moon, Navigation, Phone, RefreshCw, ScanLine, Sun, WifiOff } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";

import { claimDelivery, claimDeliveryByCode, completeDelivery, logoutCourier, releaseDelivery, reportDeliveryIssue, setCourierShift } from "@/actions/courier";
import { DELIVERY_ISSUE_LABELS, DELIVERY_ISSUE_REASONS, type DeliveryIssueReason } from "@/core/courier/issues";
import type { CourierBoard } from "@/infra/db/courier-orders";
import type { CourierOrderView } from "@/lib/courier-order";
import { cn, formatCents, formatPhone, whatsappLink } from "@/lib/utils";

import { CourierScan } from "./courier-scan";
import { RoutePanel, sortStops } from "./courier-route-panel";
import { CourierPushToggle } from "./courier-push-toggle";
import { CourierSettlementTab } from "./courier-settlement-tab";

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

function PaymentBox({ order }: { order: CourierOrderView }) {
  const p = order.payment;
  if (p.paidOnline) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-emerald-400/40 bg-emerald-500/10 p-3 text-emerald-200">
        <CheckCircle2 className="h-6 w-6 shrink-0" />
        <div>
          <p className="text-sm font-extrabold uppercase">Já pago online</p>
          <p className="text-xs">Não cobre nada do cliente ({p.label}).</p>
        </div>
      </div>
    );
  }
  const cash = p.collectMethod === "DINHEIRO";
  return (
    <div className="space-y-1 rounded-xl border-2 border-amber-400 bg-amber-400/10 p-3 text-amber-100">
      <p className="flex items-center gap-2 text-xs font-extrabold uppercase">
        {cash ? <Banknote className="h-4 w-4" /> : <CreditCard className="h-4 w-4" />} Cobrar na entrega
      </p>
      <p className="text-3xl font-black text-white">{formatCents(p.collectCents)}</p>
      <p className="text-sm font-semibold">{cash ? "Dinheiro" : `Cartão ${p.collectMethod === "DÉBITO" ? "de débito" : p.collectMethod === "CRÉDITO" ? "de crédito" : ""} na máquina`}</p>
      {cash ? (
        p.changeForCents ? (
          <p className="text-sm font-bold text-white">
            Troco para {formatCents(p.changeForCents)}
            {p.changeBackCents ? ` → levar ${formatCents(p.changeBackCents)} de troco` : ""}
          </p>
        ) : (
          <p className="text-sm font-bold text-white">Sem troco</p>
        )
      ) : null}
    </div>
  );
}

function DeliveryCard({
  order,
  now,
  pending,
  stop,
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
  onClaim: () => void;
  onRelease: () => void;
  onComplete: () => void;
  onIssue: (reason: DeliveryIssueReason) => void;
}) {
  const [confirm, setConfirm] = useState<"complete" | "release" | "issue" | null>(null);
  const [showItems, setShowItems] = useState(false);
  const a = order.address;
  const waiting = minutesSince(order.readySince, now);

  return (
    <article className={cn("space-y-3 rounded-2xl border p-4", order.mine ? "border-amber-400/60 bg-white/[0.07]" : "border-white/10 bg-white/[0.04]")}>
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-xl font-black">
            {stop ? <span className="flex h-8 w-8 items-center justify-center rounded-full bg-sky-400 text-base text-[#071329]">{stop}</span> : null}
            Pedido #{order.orderNumber}
          </p>
          {a?.neighborhood ? <p className="text-sm font-semibold text-amber-300">{a.neighborhood}</p> : null}
        </div>
        <span className="shrink-0 rounded-full bg-white/10 px-2.5 py-1 text-xs font-semibold text-white/70">{waiting < 1 ? "agora" : `há ${waiting} min`}</span>
      </header>

      {order.issue && !order.mine ? (
        <p className="flex items-center gap-2 rounded-xl border border-red-400/50 bg-red-500/10 p-2.5 text-sm font-semibold text-red-200">
          <AlertTriangle className="h-4 w-4 shrink-0" /> Voltou à fila: {order.issue}
        </p>
      ) : null}

      {a ? (
        <div className="space-y-0.5">
          <p className="flex items-start gap-2 text-base font-bold">
            <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
            <span className="min-w-0 [overflow-wrap:anywhere]">{a.line}</span>
          </p>
          {a.complement ? <p className="pl-7 text-sm font-semibold text-white/90">Compl.: {a.complement}</p> : null}
          {a.reference ? <p className="pl-7 text-sm font-semibold text-white/90">Ref.: {a.reference}</p> : null}
        </div>
      ) : null}

      {order.mine ? (
        <>
          <p className="text-sm text-white/80">
            <span className="font-bold text-white">{order.customerName}</span> • {formatPhone(order.customerPhone)}
          </p>

          <div className="grid grid-cols-2 gap-2">
            {order.mapsUrl ? (
              <a href={order.mapsUrl} target="_blank" rel="noreferrer" className={cn(btn, "bg-sky-500 text-white")}>
                <Navigation className="h-4 w-4" /> Google Maps
              </a>
            ) : null}
            {order.wazeUrl ? (
              <a href={order.wazeUrl} target="_blank" rel="noreferrer" className={cn(btn, "bg-cyan-500 text-[#071329]")}>
                <Navigation className="h-4 w-4" /> Waze
              </a>
            ) : null}
            <a href={`tel:${order.customerPhone.replace(/\D/g, "")}`} className={cn(btn, "bg-white/10 text-white")}>
              <Phone className="h-4 w-4" /> Ligar
            </a>
            <a
              href={whatsappLink(`55${order.customerPhone.replace(/\D/g, "")}`, `Olá, sou o entregador do Passaporte Burguer e cheguei com seu pedido! (#${order.orderNumber})`)}
              target="_blank"
              rel="noreferrer"
              className={cn(btn, "bg-[#25D366] text-[#052e16]")}
            >
              <MessageCircle className="h-4 w-4" /> WhatsApp
            </a>
          </div>

          <PaymentBox order={order} />

          {order.obs ? <p className="rounded-xl bg-white/10 p-3 text-sm font-semibold">Obs do cliente: {order.obs}</p> : null}

          <button type="button" onClick={() => setShowItems((v) => !v)} className="flex w-full items-center justify-between rounded-xl bg-white/5 px-3 py-2.5 text-sm font-semibold">
            Conferir a sacola ({order.items.reduce((s, i) => s + i.quantity, 0)} itens)
            <ChevronDown className={cn("h-4 w-4 transition", showItems && "rotate-180")} />
          </button>
          {showItems ? (
            <ul className="space-y-1.5 rounded-xl bg-white/5 p-3 text-sm">
              {order.items.map((i, idx) => (
                <li key={`${i.name}-${idx}`}>
                  <p className="font-bold">
                    {i.quantity}x {i.name}
                  </p>
                  {i.addons.map((x) => (
                    <p key={x} className="pl-3 text-white/70">
                      + {x}
                    </p>
                  ))}
                </li>
              ))}
            </ul>
          ) : null}

          {confirm === "complete" ? (
            <div className="space-y-2 rounded-xl border border-emerald-400/50 bg-emerald-500/10 p-3">
              <p className="text-sm font-bold">Confirmar que entregou o pedido #{order.orderNumber}{order.payment.paidOnline ? "" : ` e recebeu ${formatCents(order.payment.collectCents)}`}?</p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" disabled={pending} onClick={onComplete} className={cn(btn, "bg-emerald-500 text-[#052e16]")}>
                  Sim, entreguei
                </button>
                <button type="button" onClick={() => setConfirm(null)} className={cn(btn, "bg-white/10")}>
                  Voltar
                </button>
              </div>
            </div>
          ) : confirm === "release" ? (
            <div className="space-y-2 rounded-xl border border-red-400/50 bg-red-500/10 p-3">
              <p className="text-sm font-bold">Devolver esta entrega à fila? Outro entregador poderá pegar.</p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" disabled={pending} onClick={onRelease} className={cn(btn, "bg-red-500 text-white")}>
                  Devolver
                </button>
                <button type="button" onClick={() => setConfirm(null)} className={cn(btn, "bg-white/10")}>
                  Voltar
                </button>
              </div>
            </div>
          ) : confirm === "issue" ? (
            <div className="space-y-2 rounded-xl border border-red-400/50 bg-red-500/10 p-3">
              <p className="text-sm font-bold">O que aconteceu? A loja será avisada e a entrega volta à fila.</p>
              <div className="grid gap-2">
                {DELIVERY_ISSUE_REASONS.map((reason) => (
                  <button key={reason} type="button" disabled={pending} onClick={() => onIssue(reason)} className={cn(btn, "justify-start bg-red-500/80 text-white")}>
                    {DELIVERY_ISSUE_LABELS[reason]}
                  </button>
                ))}
                <button type="button" onClick={() => setConfirm(null)} className={cn(btn, "bg-white/10")}>
                  Voltar
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="grid grid-cols-[1fr_auto] gap-2">
                <button type="button" onClick={() => setConfirm("complete")} className={cn(btn, "h-14 bg-emerald-500 text-base text-[#052e16]")}>
                  <CheckCircle2 className="h-5 w-5" /> Entreguei
                </button>
                <button type="button" onClick={() => setConfirm("release")} className={cn(btn, "h-14 bg-white/10 text-white/80")}>
                  Devolver
                </button>
              </div>
              <button type="button" onClick={() => setConfirm("issue")} className={cn(btn, "w-full bg-red-500/20 text-red-200")}>
                <AlertTriangle className="h-4 w-4" /> Não consegui entregar
              </button>
            </div>
          )}
        </>
      ) : (
        <>
          <p className="text-sm text-white/70">{order.payment.paidOnline ? "Pago online" : `Cobrar ${formatCents(order.payment.collectCents)} (${order.payment.collectMethod?.toLowerCase()})`}</p>
          <button type="button" disabled={pending} onClick={onClaim} className={cn(btn, "h-14 w-full bg-[#F59E0B] text-base text-[#0A2540]")}>
            <Bike className="h-5 w-5" /> Pegar esta entrega
          </button>
        </>
      )}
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
        if (document.visibilityState === "visible" && !cancelled) lock = await navigator.wakeLock.request("screen");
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
    const ids = stops.map((o) => o.id);
    const i = ids.indexOf(id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    setManualOrder(ids);
  }

  const list = tab === "mine" ? stops : available;

  return (
    <main className="mx-auto max-w-md space-y-4 px-4 pb-[calc(env(safe-area-inset-bottom)+2.5rem)] pt-[calc(env(safe-area-inset-top)+1.75rem)]" onPointerDown={unlockAudio}>
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-lg font-extrabold">Olá, {name.split(" ")[0]}!</p>
          <p className="text-xs text-white/60">
            Hoje: {board.deliveredToday} {board.deliveredToday === 1 ? "entrega" : "entregas"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => void refresh(true)} disabled={!shift} aria-label="Atualizar" className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 disabled:opacity-40">
            <RefreshCw className="h-5 w-5" />
          </button>
          <form action={logoutCourier}>
            <button type="submit" aria-label="Sair" className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10">
              <LogOut className="h-5 w-5" />
            </button>
          </form>
        </div>
      </header>

      <button
        type="button"
        role="switch"
        aria-checked={shift}
        disabled={isPending}
        onClick={toggleShift}
        className={cn(
          "flex h-16 w-full items-center justify-between rounded-2xl border-2 px-5 text-left transition active:scale-[0.99] disabled:opacity-60",
          shift ? "border-emerald-400 bg-emerald-500/15" : "border-white/20 bg-white/5",
        )}
      >
        <span className="flex items-center gap-3">
          {shift ? <Sun className="h-6 w-6 text-emerald-300" /> : <Moon className="h-6 w-6 text-white/60" />}
          <span>
            <span className="block text-lg font-black">{shift ? "ONLINE" : "OFFLINE"}</span>
            <span className="block text-xs text-white/60">{shift ? "Recebendo entregas" : "Toque para começar o turno"}</span>
          </span>
        </span>
        <span className={cn("relative h-8 w-14 rounded-full transition", shift ? "bg-emerald-500" : "bg-white/20")}>
          <span className={cn("absolute top-1 h-6 w-6 rounded-full bg-white transition-all", shift ? "left-7" : "left-1")} />
        </span>
      </button>

      {pushKey ? <CourierPushToggle publicKey={pushKey} /> : null}

      {shift && storeClosed ?<p className="rounded-xl border border-white/15 bg-white/5 p-3 text-sm font-semibold text-white/80">A loja está fora do expediente. Verifico de novo a cada minuto.</p> : null}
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

      <button
        type="button"
        onClick={() => {
          unlockAudio();
          setScanError(null);
          setScanning(true);
        }}
        disabled={!shift}
        className={cn(btn, "h-14 w-full bg-[#F59E0B] text-base text-[#0A2540]")}
      >
        <ScanLine className="h-5 w-5" /> Bipar comanda
      </button>

      <div role="tablist" className="grid grid-cols-3 gap-1 rounded-xl bg-white/10 p-1">
        {(
          [
            { id: "mine", label: `Minhas (${mineOrders.length})` },
            { id: "available", label: `Livres (${available.length})` },
            { id: "settlement", label: "Acerto" },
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
          {tab === "mine" ? <RoutePanel stops={stops} origin={origin} onMove={move} /> : null}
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
