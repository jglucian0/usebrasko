"use client";

import { BellRing, Clock, Receipt, Sparkles, Users, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { clearRequests, openTable, releaseTableAction, seatReservationAction, type TablesBoardData } from "@/actions/tables-admin";
import { formatDuration, isOverTime, occupiedMinutes, TABLE_STATE_LABELS, type TableState } from "@/core/tables/table-status";
import type { TableBoardRow } from "@/infra/tables/tables";
import { cn, formatCents } from "@/lib/utils";

import { useAdminPolling } from "./admin-polling";
import { ReservationsPanel, timeLabel } from "./reservations-panel";
import { TableSessionSheet } from "./table-session-sheet";

const POLL_MS = 8_000;

const STATE_STYLE: Record<TableState, string> = {
  FREE: "border-emerald-300 bg-emerald-50 text-emerald-900",
  OCCUPIED: "border-amber-400 bg-amber-50 text-amber-950",
  NEEDS_CLEANING: "border-sky-300 bg-sky-50 text-sky-900",
  RESERVED: "border-violet-300 bg-violet-50 text-violet-900",
};

/**
 * Painel de mesas: grade por ambiente com o estado de cada mesa (livre, ocupada, a limpar, reservada), tempo de uso,
 * conta parcial e avisos ("chamou o garçom", "pediu a conta", pedidos prontos para servir). Atualiza sozinho (GET).
 */
export function TablesBoard({ initial, isOwner }: { initial: TablesBoardData; isOwner: boolean }) {
  const [data, setData] = useState(initial);
  const [now, setNow] = useState(() => Date.now());
  const [openId, setOpenId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/tables", { cache: "no-store" });
      if (!res.ok) return;
      setData((await res.json()) as TablesBoardData);
      setNow(Date.now());
    } catch {
      /* a tela segue com o último estado */
    }
  }, []);
  useAdminPolling(refresh, POLL_MS);

  // O cronômetro anda sem consultar o servidor.
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  const { settings, tables } = data;
  const open = tables.find((t) => t.id === openId) ?? null;

  async function act(key: string, fn: () => Promise<{ ok: boolean; error?: string }>) {
    setBusy(key);
    setMessage(null);
    try {
      const r = await fn();
      if (!r.ok) setMessage(r.error ?? "Não foi possível concluir.");
    } catch {
      setMessage("Sem conexão.");
    }
    await refresh();
    setBusy(null);
  }

  const summary = useMemo(() => {
    const active = tables.filter((t) => t.isActive);
    const count = (s: TableState) => active.filter((t) => t.state === s).length;
    return {
      free: count("FREE"),
      occupied: count("OCCUPIED"),
      cleaning: count("NEEDS_CLEANING"),
      inRoomCents: active.filter((t) => !t.mergedInto).reduce((sum, t) => sum + (t.session?.subtotalCents ?? 0), 0),
      calls: active.filter((t) => t.callWaiterAt || t.billRequestedAt).length,
    };
  }, [tables]);

  const groups = useMemo(() => {
    const map = new Map<string, TableBoardRow[]>();
    // Mesas juntas viram UM cartão (o da principal), com os nomes somados.
    for (const t of tables.filter((x) => x.isActive && !x.mergedInto)) {
      const key = t.area ?? "Salão";
      map.set(key, [...(map.get(key) ?? []), t]);
    }
    return [...map.entries()];
  }, [tables]);

  if (!settings.enabled) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
        <UtensilsCrossed className="mx-auto h-8 w-8 text-slate-400" />
        <p className="mt-3 text-base font-bold text-slate-900">O atendimento no salão está desligado</p>
        <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
          Ligue o salão, cadastre as mesas e imprima os QR Codes em Configurações → Salão.
        </p>
        {isOwner ? (
          <Link href="/admin/config?aba=salao" className="mt-4 inline-block rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-900">
            Abrir configurações do salão
          </Link>
        ) : null}
      </div>
    );
  }

  if (tables.filter((t) => t.isActive).length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
        Nenhuma mesa cadastrada.{" "}
        {isOwner ? (
          <Link href="/admin/config?aba=salao" className="font-bold text-amber-600 underline">
            Cadastrar mesas
          </Link>
        ) : (
          "Peça ao proprietário para cadastrar."
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <Stat label="Livres" value={String(summary.free)} tone="emerald" />
        <Stat label="Ocupadas" value={String(summary.occupied)} tone="amber" />
        <Stat label="A limpar" value={String(summary.cleaning)} tone="sky" />
        <Stat label="Chamados" value={String(summary.calls)} tone={summary.calls > 0 ? "red" : "slate"} />
        <Stat label="Em consumo" value={formatCents(summary.inRoomCents)} tone="slate" />
      </div>

      {message ? (
        <p role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm font-semibold text-red-600">
          {message}
        </p>
      ) : null}

      {groups.map(([area, list]) => (
        <section key={area} className="space-y-3">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-500">{area}</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {list.map((t) => (
              <div key={t.id} className={cn(t.mergedWith.length > 0 && "col-span-2")}>
              <TableCard
                table={t}
                now={now}
                limitMin={settings.tableTimeAlertMinutes}
                busy={busy === t.id}
                onOpen={() => setOpenId(t.id)}
                onStart={() => act(t.id, () => openTable({ tableId: t.id, guests: 1 }))}
                onRelease={() => act(t.id, () => releaseTableAction({ tableId: t.id }))}
                onClear={() => act(t.id, () => clearRequests({ tableId: t.id }))}
                onSeat={() => {
                  const booking = data.reservations.find((r) => r.tableId === t.id);
                  if (booking) void act(t.id, () => seatReservationAction({ reservationId: booking.id }));
                }}
              />
              </div>
            ))}
          </div>
        </section>
      ))}

      <ReservationsPanel reservations={data.reservations} tables={tables} now={now} onChanged={refresh} />

      {open ? (
        <TableSessionSheet
          key={open.id}
          table={open}
          allTables={tables}
          waiters={data.waiters}
          settings={settings}
          onClose={() => setOpenId(null)}
          onChanged={refresh}
        />
      ) : null}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone: "emerald" | "amber" | "sky" | "red" | "slate" }) {
  const tones = {
    emerald: "text-emerald-700",
    amber: "text-amber-700",
    sky: "text-sky-700",
    red: "text-red-600",
    slate: "text-slate-900",
  } as const;
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{label}</p>
      <p className={cn("mt-0.5 text-xl font-extrabold", tones[tone])}>{value}</p>
    </div>
  );
}

function TableCard({
  table,
  now,
  limitMin,
  busy,
  onOpen,
  onStart,
  onRelease,
  onClear,
  onSeat,
}: {
  table: TableBoardRow;
  now: number;
  limitMin: number;
  busy: boolean;
  onOpen: () => void;
  onStart: () => void;
  onRelease: () => void;
  onClear: () => void;
  onSeat: () => void;
}) {
  const s = table.session;
  const minutes = occupiedMinutes(s?.openedAt, now);
  const over = !!s && isOverTime(s.openedAt, limitMin, now);
  const requested = !!(table.callWaiterAt || table.billRequestedAt);

  return (
    <div
      className={cn(
        "relative flex min-h-[132px] flex-col rounded-2xl border-2 p-3",
        STATE_STYLE[table.state],
        over && "border-red-400 bg-red-50 text-red-950",
        requested && "ring-2 ring-red-500 ring-offset-1",
      )}
    >
      <button type="button" onClick={table.state === "OCCUPIED" ? onOpen : undefined} className="flex-1 text-left" aria-label={`Mesa ${table.label}`}>
        <div className="flex items-start justify-between gap-2">
          <span className="text-2xl font-extrabold leading-none">{[table.label, ...table.mergedWith.map((m) => m.label)].join(" + ")}</span>
          <span className="rounded-md bg-white/70 px-1.5 py-0.5 text-[10px] font-bold uppercase">{TABLE_STATE_LABELS[table.state]}</span>
        </div>
        <p className="mt-1 flex items-center gap-1 text-xs opacity-70">
          <Users className="h-3 w-3" /> {s ? `${s.guests} / ` : ""}
          {table.seats} lugares
        </p>

        {s ? (
          <div className="mt-2 space-y-1 text-xs">
            <p className={cn("flex items-center gap-1 font-bold", over && "text-red-700")}>
              <Clock className="h-3.5 w-3.5" /> {formatDuration(minutes)}
              {over ? " • passou do tempo" : ""}
            </p>
            <p className="font-bold">{formatCents(s.subtotalCents)}</p>
            <div className="flex flex-wrap gap-1">
              {s.kitchenCount > 0 ? <Chip tone="amber">{s.kitchenCount} na cozinha</Chip> : null}
              {s.readyCount > 0 ? <Chip tone="emerald">{s.readyCount} p/ servir</Chip> : null}
              {s.waiterName ? <Chip tone="slate">{s.waiterName}</Chip> : null}
            </div>
          </div>
        ) : null}

        {table.mergedInto ? <p className="mt-1 text-xs font-bold text-violet-700">Junta com a mesa {table.mergedInto}</p> : null}
        {table.mergedWith.length > 0 ? <p className="mt-1 text-xs font-bold text-violet-700">{table.mergedWith.length + 1} mesas juntas</p> : null}

        {table.state === "RESERVED" && table.nextReservationAt ? (
          <p className="mt-2 text-xs font-bold">
            Reservada às {timeLabel(table.nextReservationAt).slice(-5)}
            {table.reservationName ? " • " + table.reservationName : ""}
          </p>
        ) : null}

        {requested ? (
          <p className="mt-2 flex items-center gap-1 text-xs font-extrabold text-red-600">
            <BellRing className="h-3.5 w-3.5" /> {table.billRequestedAt ? "Pediu a conta" : "Chamou o garçom"}
          </p>
        ) : null}
      </button>

      <div className="mt-2 flex gap-1.5">
        {table.state === "FREE" ? (
          <button type="button" disabled={busy} onClick={onStart} className="h-9 flex-1 rounded-lg bg-emerald-600 text-xs font-bold text-white disabled:opacity-60">
            Abrir mesa
          </button>
        ) : null}
        {table.state === "RESERVED" ? (
          <>
            <button type="button" disabled={busy} onClick={onSeat} className="h-9 flex-1 rounded-lg bg-violet-600 text-xs font-bold text-white disabled:opacity-60">
              Cliente chegou
            </button>
            <button type="button" disabled={busy} onClick={onStart} className="h-9 rounded-lg border border-violet-300 bg-white px-2 text-xs font-bold text-violet-800 disabled:opacity-60" title="Usar a mesa agora, sem a reserva">
              Abrir
            </button>
          </>
        ) : null}
        {table.state === "NEEDS_CLEANING" ? (
          <button type="button" disabled={busy} onClick={onRelease} className="flex h-9 flex-1 items-center justify-center gap-1 rounded-lg bg-sky-600 text-xs font-bold text-white disabled:opacity-60">
            <Sparkles className="h-3.5 w-3.5" /> Liberar mesa
          </button>
        ) : null}
        {table.state === "OCCUPIED" ? (
          <button type="button" onClick={onOpen} className="flex h-9 flex-1 items-center justify-center gap-1 rounded-lg bg-slate-900 text-xs font-bold text-white">
            <Receipt className="h-3.5 w-3.5" /> Ver conta
          </button>
        ) : null}
        {requested ? (
          <button type="button" disabled={busy} onClick={onClear} className="h-9 rounded-lg border border-red-300 bg-white px-2 text-xs font-bold text-red-600 disabled:opacity-60" title="Marcar como atendido">
            Atendi
          </button>
        ) : null}
      </div>
    </div>
  );
}

function Chip({ tone, children }: { tone: "amber" | "emerald" | "slate"; children: React.ReactNode }) {
  const tones = {
    amber: "bg-amber-500/20 text-amber-800",
    emerald: "bg-emerald-500/20 text-emerald-800",
    slate: "bg-slate-500/15 text-slate-700",
  } as const;
  return <span className={cn("rounded-md px-1.5 py-0.5 text-[10px] font-bold", tones[tone])}>{children}</span>;
}
