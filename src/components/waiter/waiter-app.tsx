"use client";

import { BellRing, CheckCircle2, ConciergeBell, Loader2, LogOut, Plus, Receipt, Users } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { PublicTenant } from "@/actions/storefront";
import {
  logoutWaiter,
  waiterAttendTable,
  waiterOpenTable,
  waiterRequestBill,
  waiterServeOrder,
  waiterTakeTable,
} from "@/actions/waiter";
import type { CatalogCategory } from "@/core/schemas/product";
import { formatDuration, occupiedMinutes, TABLE_STATE_LABELS } from "@/core/tables/table-status";
import type { WaiterBoard, WaiterTable } from "@/infra/tables/waiter-board";
import { cn, formatCents } from "@/lib/utils";

import { WaiterOrder } from "./waiter-order";

const POLL_MS = 5_000;
/** Fora do expediente o servidor responde "idle": consulta bem mais espaçada. */
const CLOSED_POLL_MS = 60_000;

/** Bipe curto (Web Audio): o contexto só toca depois de um toque do usuário. */
function beep(ctx: AudioContext | null) {
  if (!ctx) return;
  try {
    void ctx.resume();
    [0, 0.25].forEach((offset) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 740;
      gain.gain.value = 0.25;
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + offset);
      osc.stop(ctx.currentTime + offset + 0.18);
    });
  } catch {
    /* sem áudio neste aparelho */
  }
}

const STATE_STYLE: Record<WaiterTable["state"], string> = {
  FREE: "border-emerald-400/40 bg-emerald-500/10",
  OCCUPIED: "border-amber-400/50 bg-amber-500/10",
  NEEDS_CLEANING: "border-sky-400/40 bg-sky-500/10",
  RESERVED: "border-violet-400/40 bg-violet-500/10",
};

type Props = {
  name: string;
  tenant: PublicTenant;
  categories: CatalogCategory[];
  storeOpen: boolean;
  initial: WaiterBoard;
  alertMinutes: number;
};

export function WaiterApp({ name, tenant, categories, storeOpen, initial, alertMinutes }: Props) {
  const [board, setBoard] = useState<WaiterBoard>(initial);
  const [tab, setTab] = useState<"mine" | "all">("mine");
  const [selected, setSelected] = useState<string | null>(null);
  const [ordering, setOrdering] = useState<{ tableId: string; label: string; guests: number } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [guests, setGuests] = useState(2);
  const [now, setNow] = useState(() => Date.now());
  const [closed, setClosed] = useState(false);

  const signatureRef = useRef(initial.signature);
  const seenReady = useRef(new Set(initial.ready.map((o) => o.id)));
  const seenCalls = useRef(new Set(initial.tables.filter((t) => t.callWaiterAt).map((t) => `${t.id}:${t.callWaiterAt}`)));
  const audioRef = useRef<AudioContext | null>(null);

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
      const res = await fetch(`/api/waiter/tables${force || !signatureRef.current ? "" : `?sig=${signatureRef.current}`}`, { cache: "no-store" });
      if (res.status === 401) {
        window.location.href = "/garcom/login";
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as (WaiterBoard & { unchanged?: undefined }) | { unchanged: true } | { skipped: true; reason: string };
      if ("skipped" in data) {
        setClosed(true);
        return;
      }
      setClosed(false);
      if ("unchanged" in data && data.unchanged) return;
      const next = data as WaiterBoard;
      signatureRef.current = next.signature;

      // Aviso (som + vibração) só para o que é novo e é meu: pedido pronto das minhas mesas e chamado nas minhas mesas.
      let alert = false;
      for (const o of next.ready) {
        if (!seenReady.current.has(o.id)) {
          seenReady.current.add(o.id);
          if (o.mine) alert = true;
        }
      }
      for (const t of next.tables) {
        if (!t.callWaiterAt) continue;
        const key = `${t.id}:${t.callWaiterAt}`;
        if (!seenCalls.current.has(key)) {
          seenCalls.current.add(key);
          if (t.mine || !t.session?.waiterName) alert = true;
        }
      }
      if (alert) {
        navigator.vibrate?.([250, 120, 250]);
        beep(audioRef.current);
      }
      setBoard(next);
    } catch {
      /* sem rede: tenta no próximo ciclo */
    }
  }, []);

  useEffect(() => {
    const tick = () => {
      setNow(Date.now());
      if (document.visibilityState === "visible") void refresh();
    };
    const timer = window.setInterval(tick, closed ? CLOSED_POLL_MS : POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && void refresh(true);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh, closed]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(t);
  }, [toast]);

  const mineCount = board.tables.filter((t) => t.mine).length;
  const visible = useMemo(() => {
    const list = tab === "mine" ? board.tables.filter((t) => t.mine || (t.session && !t.session.waiterName)) : board.tables;
    return list;
  }, [board.tables, tab]);
  const selectedTable = selected ? (board.tables.find((t) => t.id === selected) ?? null) : null;
  const readyMine = board.ready.filter((o) => o.mine || !board.tables.some((t) => t.label === o.tableLabel && t.session?.waiterName));

  async function run(key: string, fn: () => Promise<{ ok: boolean; error?: string }>, success?: string) {
    unlockAudio();
    setBusy(key);
    try {
      const r = await fn();
      if (!r.ok) setToast(r.error ?? "Não foi possível concluir.");
      else if (success) setToast(success);
      await refresh(true);
    } catch {
      setToast("Sem conexão. Tente de novo.");
    } finally {
      setBusy(null);
    }
  }

  if (ordering) {
    return (
      <WaiterOrder
        tenant={tenant}
        categories={categories}
        storeOpen={storeOpen}
        tableId={ordering.tableId}
        tableLabel={ordering.label}
        guests={ordering.guests}
        onBack={() => setOrdering(null)}
        onSent={(n) => {
          setOrdering(null);
          setToast(`Pedido #${n} enviado para a cozinha.`);
          void refresh(true);
        }}
      />
    );
  }

  return (
    <div onPointerDown={unlockAudio} className="mx-auto min-h-dvh max-w-2xl pb-24">
      <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-white/10 bg-[#060E1F]/95 px-4 py-3 backdrop-blur">
        <div className="min-w-0">
          <p className="truncate text-base font-extrabold">Olá, {name.split(" ")[0]}</p>
          <p className="text-xs text-white/60">
            {mineCount} {mineCount === 1 ? "mesa sua" : "mesas suas"} {closed ? "• fora do expediente" : ""}
          </p>
        </div>
        <form action={logoutWaiter}>
          <button type="submit" aria-label="Sair" className="flex h-10 w-10 items-center justify-center rounded-xl text-white/60 hover:bg-white/10">
            <LogOut className="h-5 w-5" />
          </button>
        </form>
      </header>

      {!board.enabled ? (
        <p className="m-4 rounded-xl border border-amber-400/40 bg-amber-500/10 p-4 text-sm text-amber-100">O salão está desligado pela loja. Fale com o gerente.</p>
      ) : null}

      {readyMine.length > 0 ? (
        <section className="space-y-2 px-4 pt-4" aria-label="Prontos para servir">
          <h2 className="flex items-center gap-2 text-sm font-bold text-emerald-300">
            <ConciergeBell className="h-4 w-4" /> Prontos para servir ({readyMine.length})
          </h2>
          {readyMine.map((o) => (
            <div key={o.id} className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-400/40 bg-emerald-500/10 p-3">
              <p className="font-bold">
                Mesa {o.tableLabel} <span className="text-sm font-normal text-white/60">• pedido #{o.orderNumber}</span>
              </p>
              <button
                type="button"
                disabled={busy === `serve-${o.id}`}
                onClick={() => run(`serve-${o.id}`, () => waiterServeOrder({ orderId: o.id }), "Servido.")}
                className="flex h-11 items-center gap-1 rounded-xl bg-emerald-500 px-4 text-sm font-extrabold text-emerald-950 disabled:opacity-60"
              >
                {busy === `serve-${o.id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Servi
              </button>
            </div>
          ))}
        </section>
      ) : null}

      <div className="flex gap-2 px-4 pt-4">
        {(
          [
            ["mine", "Minhas mesas"],
            ["all", "Todas as mesas"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={cn("h-11 flex-1 rounded-xl text-sm font-bold", tab === id ? "bg-amber-500 text-slate-900" : "bg-white/10 text-white/70")}
          >
            {label}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <p className="px-6 py-12 text-center text-sm text-white/60">
          {tab === "mine" ? "Você ainda não tem mesas. Abra uma em “Todas as mesas”." : "Nenhuma mesa cadastrada."}
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3">
          {visible.map((t) => {
            const minutes = occupiedMinutes(t.session?.openedAt, now);
            const over = !!t.session && minutes >= alertMinutes;
            return (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => {
                    unlockAudio();
                    setSelected(t.id);
                  }}
                  className={cn("relative flex min-h-[112px] w-full flex-col justify-between rounded-2xl border p-3 text-left", STATE_STYLE[t.state], t.mine && "ring-2 ring-amber-400")}
                >
                  <div className="flex items-start justify-between gap-1">
                    <span className="text-2xl font-extrabold leading-none">{t.label}</span>
                    <span className="flex gap-1">
                      {t.callWaiterAt ? <BellRing className="h-4 w-4 animate-pulse text-amber-300" aria-label="Chamando" /> : null}
                      {t.billRequestedAt ? <Receipt className="h-4 w-4 text-sky-300" aria-label="Pediu a conta" /> : null}
                    </span>
                  </div>
                  <div className="text-xs text-white/70">
                    <p className="font-semibold">{TABLE_STATE_LABELS[t.state]}</p>
                    {t.session ? (
                      <>
                        <p className={cn(over && "font-bold text-red-300")}>
                          {formatDuration(minutes)} • {formatCents(t.session.subtotalCents)}
                        </p>
                        {t.session.readyCount > 0 ? <p className="font-bold text-emerald-300">{t.session.readyCount} pronto(s)</p> : null}
                        {t.mergedInto ? <p className="font-semibold text-violet-300">Junta c/ {t.mergedInto}</p> : null}
                        {!t.mine && t.session.waiterName ? <p className="truncate">{t.session.waiterName}</p> : null}
                      </>
                    ) : (
                      <p className="flex items-center gap-1">
                        <Users className="h-3 w-3" /> {t.seats} lugares
                      </p>
                    )}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {selectedTable ? (
        <div className="fixed inset-0 z-40 flex items-end bg-black/70" onClick={() => setSelected(null)}>
          <div className="mx-auto w-full max-w-2xl space-y-3 rounded-t-3xl bg-[#0B1B36] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-extrabold">Mesa {selectedTable.label}</h2>
              <span className="text-sm text-white/60">{TABLE_STATE_LABELS[selectedTable.state]}</span>
            </div>

            {selectedTable.session ? (
              <>
                <p className="text-sm text-white/70">
                  {selectedTable.session.guests} {selectedTable.session.guests === 1 ? "pessoa" : "pessoas"} • conta parcial {formatCents(selectedTable.session.subtotalCents)}
                  {selectedTable.session.waiterName ? ` • ${selectedTable.session.waiterName}` : " • sem garçom"}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setOrdering({ tableId: selectedTable.id, label: selectedTable.label, guests: selectedTable.session!.guests });
                    setSelected(null);
                  }}
                  className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[#F59E0B] text-lg font-extrabold text-[#0A2540]"
                >
                  <Plus className="h-5 w-5" /> Lançar pedido
                </button>
                <div className="grid grid-cols-2 gap-2">
                  {!selectedTable.session.waiterName ? (
                    <button
                      type="button"
                      disabled={!!busy}
                      onClick={() => run("take", () => waiterTakeTable({ sessionId: selectedTable.session!.id }), "A mesa agora é sua.")}
                      className="col-span-2 h-12 rounded-xl border border-amber-400/60 text-sm font-bold text-amber-200 disabled:opacity-60"
                    >
                      Assumir esta mesa
                    </button>
                  ) : null}
                  {selectedTable.callWaiterAt ? (
                    <button type="button" disabled={!!busy} onClick={() => run("attend", () => waiterAttendTable({ tableId: selectedTable.id }), "Chamado atendido.")} className="h-12 rounded-xl bg-white/10 text-sm font-bold disabled:opacity-60">
                      Atendi o chamado
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={!!busy || !!selectedTable.billRequestedAt}
                    onClick={() => run("bill", () => waiterRequestBill({ tableId: selectedTable.id }), "Caixa avisado: a mesa quer a conta.")}
                    className="h-12 rounded-xl bg-white/10 text-sm font-bold disabled:opacity-50"
                  >
                    {selectedTable.billRequestedAt ? "Conta já pedida" : "Pedir fechamento"}
                  </button>
                </div>
                <p className="text-xs text-white/50">A conta é fechada e paga no caixa (painel).</p>
              </>
            ) : selectedTable.state === "NEEDS_CLEANING" ? (
              <p className="rounded-xl bg-sky-500/10 p-4 text-sm text-sky-100">Esta mesa está sendo limpa. O caixa libera quando estiver pronta (você ainda pode abrir se alguém já sentou).</p>
            ) : null}

            {!selectedTable.session ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between rounded-xl bg-white/5 p-3">
                  <span className="text-sm font-semibold">Pessoas na mesa</span>
                  <span className="flex items-center gap-3">
                    <button type="button" aria-label="Menos uma pessoa" onClick={() => setGuests((g) => Math.max(1, g - 1))} className="h-10 w-10 rounded-full bg-white/10 text-xl font-bold">
                      −
                    </button>
                    <span className="w-6 text-center text-lg font-extrabold">{guests}</span>
                    <button type="button" aria-label="Mais uma pessoa" onClick={() => setGuests((g) => Math.min(40, g + 1))} className="h-10 w-10 rounded-full bg-white/10 text-xl font-bold">
                      +
                    </button>
                  </span>
                </div>
                <button
                  type="button"
                  disabled={!!busy}
                  onClick={async () => {
                    const t = selectedTable;
                    await run(
                      "open",
                      async () => {
                        const r = await waiterOpenTable({ tableId: t.id, guests });
                        if (r.ok) setOrdering({ tableId: t.id, label: t.label, guests });
                        return r;
                      },
                    );
                    setSelected(null);
                  }}
                  className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[#F59E0B] text-lg font-extrabold text-[#0A2540] disabled:opacity-60"
                >
                  {busy === "open" ? <Loader2 className="h-5 w-5 animate-spin" /> : <Plus className="h-5 w-5" />} Abrir mesa e pedir
                </button>
              </div>
            ) : null}

            <button type="button" onClick={() => setSelected(null)} className="h-11 w-full rounded-xl text-sm font-semibold text-white/60">
              Fechar
            </button>
          </div>
        </div>
      ) : null}

      {toast ? (
        <div role="status" className="fixed inset-x-4 bottom-6 z-50 mx-auto max-w-md rounded-2xl bg-white p-3 text-center text-sm font-bold text-slate-900 shadow-xl">
          {toast}
        </div>
      ) : null}
    </div>
  );
}
