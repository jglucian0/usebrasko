"use client";

import { ArrowRightLeft, Link2, Minus, Plus, Receipt, Search, Send, Unlink } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { advanceOrder } from "@/actions/admin";
import {
  assignWaiter,
  closeSession,
  getSessionDetail,
  getTableMenu,
  cancelItemAction,
  mergeTablesAction,
  moveSession,
  printPreBillAction,
  transferItemsAction,
  unmergeTableAction,
  placeTableOrder,
  type TableMenuProduct,
} from "@/actions/tables-admin";
import { statusLabelFor } from "@/core/orders/state-machine";
import type { OrderStatus } from "@/core/schemas/common";
import type { DineInSettings } from "@/core/store/dine-in-settings";
import { calculateBill, splitByItems, splitEvenly, type BillPayment } from "@/core/tables/bill";
import { formatDuration, occupiedMinutes } from "@/core/tables/table-status";
import type { SessionDetail, TableBoardRow } from "@/infra/tables/tables";
import { cn, formatCents } from "@/lib/utils";

import { Sheet } from "../ui/sheet";
import { PreBillDialog } from "./pre-bill-dialog";
import type { PreBillData } from "@/lib/escpos-prebill";
import { useAttemptKey } from "@/lib/use-attempt-key";

type Tab = "CONTA" | "PEDIDO" | "FECHAR";

const STATUS_STYLE: Record<string, string> = {
  RECEIVED: "bg-amber-500/20 text-amber-800",
  PREPARING: "bg-sky-500/20 text-sky-800",
  READY_FOR_PICKUP: "bg-emerald-500/20 text-emerald-800",
  DELIVERED: "bg-slate-500/15 text-slate-600",
  CANCELED: "bg-red-500/15 text-red-600",
};

const METHOD_LABEL: Record<BillPayment["method"], string> = {
  PIX: "Pix",
  CASH: "Dinheiro",
  CARD_ON_DELIVERY: "Cartão (maquininha)",
  CREDIT_CARD: "Cartão online",
};
const METHODS: BillPayment["method"][] = ["PIX", "CASH", "CARD_ON_DELIVERY"];

/** Gaveta da conta de uma mesa: pedidos, lançar pedido, fechar a conta (taxa, divisão, pagamentos) e trocar de mesa. */
export function TableSessionSheet({
  table,
  allTables,
  waiters,
  settings,
  onClose,
  onChanged,
}: {
  table: TableBoardRow;
  allTables: TableBoardRow[];
  waiters: { id: string; name: string }[];
  settings: DineInSettings;
  onClose: () => void;
  onChanged: () => Promise<void> | void;
}) {
  const sessionId = table.session?.id ?? null;
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [tab, setTab] = useState<Tab>("CONTA");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    if (!sessionId) return;
    const r = await getSessionDetail({ sessionId }).catch(() => null);
    if (r?.ok) setDetail(r.data);
  }, [sessionId]);

  useEffect(() => {
    void reload();
  }, [reload, table.session?.subtotalCents, table.session?.kitchenCount, table.session?.readyCount]);

  async function run<T>(fn: () => Promise<{ ok: true; data: T } | { ok: false; error: string }>, then?: (d: T) => void) {
    setBusy(true);
    setError(null);
    try {
      const r = await fn();
      if (!r.ok) setError(r.error);
      else then?.(r.data);
    } catch {
      setError("Sem conexão. Tente novamente.");
    }
    await Promise.all([reload(), onChanged()]);
    setBusy(false);
  }

  if (!sessionId) {
    return (
      <Sheet open onOpenChange={(o) => !o && onClose()} title={`Mesa ${table.label}`} side="right">
        <p className="p-6 text-sm text-slate-500">Esta mesa não tem conta aberta.</p>
      </Sheet>
    );
  }

  const minutes = occupiedMinutes(table.session?.openedAt);

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={`Mesa ${table.label}`} side="right" className="max-w-lg">
      <div className="flex h-full min-h-0 flex-col">
        <header className="border-b border-slate-200 px-5 pb-3 pt-5">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Conta aberta há {formatDuration(minutes)}</p>
          <h2 className="text-2xl font-extrabold text-slate-900">Mesa {table.label}</h2>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            <label className="flex items-center gap-1.5 text-slate-500">
              Garçom
              <select
                value={table.session?.waiterId ?? ""}
                disabled={busy}
                onChange={(e) => void run(() => assignWaiter({ sessionId, waiterId: e.target.value || null }))}
                className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-900"
              >
                <option value="">Ninguém</option>
                {waiters.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <nav className="mt-3 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 text-sm font-bold">
            {(
              [
                ["CONTA", "Conta"],
                ["PEDIDO", "Novo pedido"],
                ["FECHAR", "Fechar"],
              ] as const
            ).map(([id, label]) => (
              <button key={id} type="button" onClick={() => setTab(id)} className={cn("h-9 rounded-lg", tab === id ? "bg-white text-slate-900 shadow" : "text-slate-500")}>
                {label}
              </button>
            ))}
          </nav>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {error ? (
            <p role="alert" className="mb-3 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm font-semibold text-red-600">
              {error}
            </p>
          ) : null}
          {notice ? (
            <p role="status" className="mb-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm font-semibold text-emerald-700">
              {notice}
            </p>
          ) : null}

          {!detail ? (
            <p className="py-10 text-center text-sm text-slate-400">Carregando…</p>
          ) : tab === "CONTA" ? (
            <AccountTab detail={detail} busy={busy} allTables={allTables} table={table} currentTableId={table.id} run={run} sessionId={sessionId} onMoved={onClose} />
          ) : tab === "PEDIDO" ? (
            <NewOrderTab
              tableId={table.id}
              busy={busy}
              run={run}
              onPlaced={(n) => {
                setNotice(`Pedido #${n} enviado para a cozinha.`);
                setTab("CONTA");
              }}
            />
          ) : (
            <CloseTab
              detail={detail}
              settings={settings}
              busy={busy}
              run={run}
              onClosed={(msg) => {
                setNotice(msg);
                onClose();
              }}
              onError={setError}
            />
          )}
        </div>
      </div>
    </Sheet>
  );
}

type Run = <T>(fn: () => Promise<{ ok: true; data: T } | { ok: false; error: string }>, then?: (d: T) => void) => Promise<void>;

function AccountTab({
  detail,
  busy,
  run,
  sessionId,
  allTables,
  table,
  currentTableId,
  onMoved,
}: {
  table: TableBoardRow;
  detail: SessionDetail;
  busy: boolean;
  run: Run;
  sessionId: string;
  allTables: TableBoardRow[];
  currentTableId: string;
  onMoved: () => void;
}) {
  const freeTables = allTables.filter((t) => t.isActive && t.id !== currentTableId && t.state !== "OCCUPIED");
  const [target, setTarget] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [cancelingId, setCancelingId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [destSession, setDestSession] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const [preBill, setPreBill] = useState<PreBillData | null>(null);
  const [printMsg, setPrintMsg] = useState<string | null>(null);
  const open = detail.status === "OPEN";
  // Mesas com conta aberta (que não sejam esta): destino das transferências. Mesas juntas contam uma vez (a principal).
  const transferTargets = allTables.filter((t) => t.isActive && t.session && t.session.id !== sessionId && !t.mergedInto);
  const togglePick = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  return (
    <div className="space-y-4">
      {detail.orders.length === 0 ? <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">Nenhum pedido ainda. Use "Novo pedido".</p> : null}
      <ul className="space-y-3">
        {detail.orders.map((o) => (
          <li key={o.id} className="rounded-xl border border-slate-200 p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-extrabold text-slate-900">
                #{o.number}
                <span className="ml-2 text-xs font-normal text-slate-400">{o.origin === "QR" ? "QR" : o.origin === "WAITER" ? "garçom" : "painel"}</span>
              </p>
              <span className={cn("rounded-md px-2 py-0.5 text-[11px] font-bold", STATUS_STYLE[o.status])}>{statusLabelFor(o.status as OrderStatus, "DINE_IN")}</span>
            </div>
            <ul className="mt-2 space-y-1 text-sm text-slate-700">
              {o.lines.map((l) => (
                <li key={l.id} className="space-y-1.5">
                  <div className="flex items-start justify-between gap-3">
                    <label className="flex min-w-0 items-start gap-2">
                      {open && o.status !== "CANCELED" ? (
                        <input type="checkbox" checked={picked.includes(l.id)} onChange={() => togglePick(l.id)} className="mt-1 h-4 w-4 shrink-0" aria-label={"Selecionar " + l.name + " para transferir"} />
                      ) : null}
                      <span>
                        {l.quantity}x {l.name}
                        {l.addons.length ? <span className="block text-xs text-slate-400">+ {l.addons.join(", ")}</span> : null}
                      </span>
                    </label>
                    <span className="flex shrink-0 items-center gap-2 text-slate-500">
                      {formatCents(l.totalCents)}
                      {open && o.status !== "CANCELED" ? (
                        <button type="button" onClick={() => { setCancelingId(cancelingId === l.id ? null : l.id); setReason(""); setLocalError(null); }} className="rounded-md border border-red-200 px-2 py-0.5 text-[11px] font-bold text-red-600">
                          Cancelar
                        </button>
                      ) : null}
                    </span>
                  </div>
                  {cancelingId === l.id ? (
                    <div className="space-y-1.5 rounded-lg bg-red-50 p-2">
                      <input
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        maxLength={200}
                        placeholder="Motivo do cancelamento (mín. 5 letras)"
                        className="h-9 w-full rounded-md border border-red-200 bg-white px-2 text-sm text-slate-900"
                        aria-label="Motivo do cancelamento"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busy || reason.trim().length < 5}
                          onClick={() =>
                            void run(
                              () => cancelItemAction({ itemId: l.id, reason }).then((r) => (r.ok ? { ok: true as const, data: null } : r)),
                              () => setCancelingId(null),
                            )
                          }
                          className="h-9 flex-1 rounded-md bg-red-600 text-xs font-bold text-white disabled:opacity-50"
                        >
                          Confirmar cancelamento
                        </button>
                        <button type="button" onClick={() => setCancelingId(null)} className="h-9 rounded-md border border-slate-300 bg-white px-3 text-xs font-bold text-slate-600">
                          Voltar
                        </button>
                      </div>
                      <p className="text-[11px] text-red-700">Fica registrado quem cancelou, quando e o motivo.</p>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
            {o.notes ? <p className="mt-1 text-xs italic text-slate-400">{o.notes.replace(/^\[Mesa [^\]]+\]\s*/, "")}</p> : null}
            {o.status === "READY_FOR_PICKUP" ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void run(() => advanceOrder({ orderId: o.id }).then((r) => (r.ok ? { ok: true as const, data: null } : r)))}
                className="mt-2 h-9 w-full rounded-lg bg-emerald-600 text-sm font-bold text-white disabled:opacity-60"
              >
                Marcar como servido
              </button>
            ) : null}
          </li>
        ))}
      </ul>

      <div className="rounded-xl bg-slate-50 p-3 text-sm">
        <Row label="Consumo" value={formatCents(detail.bill.subtotalCents)} />
        {detail.serviceFeePct > 0 ? <Row label={`Serviço (${detail.serviceFeePct}%)`} value={formatCents(detail.bill.serviceFeeCents)} muted /> : null}
        <Row label="Total" value={formatCents(detail.bill.totalCents)} strong />
      </div>

      {open ? (
        <div className="space-y-1">
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(
                () => printPreBillAction({ sessionId }),
                (r) => {
                  if (r.printed) setPrintMsg("Conferência enviada para a impressora do caixa.");
                  else {
                    setPrintMsg("Sem impressora do caixa conectada: abrindo a impressão pelo navegador.");
                    setPreBill(r.data);
                  }
                },
              )
            }
            className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white text-sm font-bold text-slate-800 disabled:opacity-60"
          >
            <Receipt className="h-4 w-4" /> Imprimir conferência
          </button>
          {printMsg ? <p className="text-center text-xs text-slate-500">{printMsg}</p> : null}
        </div>
      ) : null}
      {preBill ? <PreBillDialog data={preBill} onClose={() => setPreBill(null)} /> : null}

      {open && picked.length > 0 ? (
        <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3">
          <p className="text-xs font-bold uppercase tracking-wider text-amber-800">Transferir {picked.length} {picked.length === 1 ? "item" : "itens"} para outra mesa</p>
          {transferTargets.length === 0 ? (
            <p className="text-xs text-amber-900">Nenhuma outra mesa com conta aberta. Abra a mesa de destino primeiro.</p>
          ) : (
            <div className="flex gap-2">
              <select value={destSession} onChange={(e) => setDestSession(e.target.value)} className="h-10 flex-1 rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900" aria-label="Mesa de destino dos itens">
                <option value="">Escolha a mesa…</option>
                {transferTargets.map((t) => (
                  <option key={t.id} value={t.session!.id}>
                    Mesa {[t.label, ...t.mergedWith.map((m) => m.label)].join(" + ")}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy || !destSession}
                onClick={() =>
                  void run(
                    () => transferItemsAction({ itemIds: picked, toSessionId: destSession }).then((r) => (r.ok ? { ok: true as const, data: null } : r)),
                    () => {
                      setPicked([]);
                      setDestSession("");
                    },
                  )
                }
                className="h-10 rounded-lg bg-brand px-4 text-sm font-bold text-white disabled:opacity-50"
              >
                Transferir
              </button>
            </div>
          )}
          {localError ? <p className="text-xs font-semibold text-red-600">{localError}</p> : null}
        </div>
      ) : null}

      {detail.history.length > 0 ? (
        <div className="space-y-1.5 rounded-xl border border-slate-200 p-3">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Histórico de itens</p>
          <ul className="space-y-1.5 text-xs text-slate-600">
            {detail.history.map((h) => (
              <li key={h.id}>
                <span className="font-bold text-slate-800">{new Date(h.createdAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })}</span>{" "}
                {h.kind === "ITEM_CANCELED"
                  ? "cancelou " + h.quantity + "x " + h.itemName + " (" + formatCents(h.amountCents) + ") — motivo: " + h.reason
                  : "transferiu " + h.quantity + "x " + h.itemName + " da mesa " + h.fromLabel + " para a mesa " + h.toLabel}
                {" • "}
                <span className="font-semibold">{h.actorName}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <MergeBlock table={table} allTables={allTables} sessionId={sessionId} busy={busy} run={run} />

      {table.mergedInto ? null : (
      <div className="rounded-xl border border-slate-200 p-3">
        <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">
          <ArrowRightLeft className="h-3.5 w-3.5" /> Trocar de mesa
        </p>
        <div className="flex gap-2">
          <select value={target} onChange={(e) => setTarget(e.target.value)} className="h-10 flex-1 rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900" aria-label="Mesa de destino">
            <option value="">Escolha a mesa…</option>
            {freeTables.map((t) => (
              <option key={t.id} value={t.id}>
                Mesa {t.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={busy || !target}
            onClick={() => void run(() => moveSession({ sessionId, toTableId: target }).then((r) => (r.ok ? { ok: true as const, data: null } : r)), onMoved)}
            className="h-10 rounded-lg bg-slate-900 px-4 text-sm font-bold text-white disabled:opacity-50"
          >
            Trocar
          </button>
        </div>
      </div>
      )}
    </div>
  );
}

function Row({ label, value, strong, muted }: { label: string; value: string; strong?: boolean; muted?: boolean }) {
  return (
    <p className={cn("flex justify-between py-0.5", strong && "mt-1 border-t border-slate-200 pt-2 text-base font-extrabold text-slate-900", muted && "text-slate-500")}>
      <span>{label}</span>
      <span>{value}</span>
    </p>
  );
}

function NewOrderTab({
  tableId,
  busy,
  run,
  onPlaced,
}: {
  tableId: string;
  busy: boolean;
  run: Run;
  onPlaced: (orderNumber: number) => void;
}) {
  const [menu, setMenu] = useState<TableMenuProduct[] | null>(null);
  const [query, setQuery] = useState("");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [notes, setNotes] = useState("");

  useEffect(() => {
    void getTableMenu()
      .then((r) => setMenu(r.ok ? r.data : []))
      .catch(() => setMenu([]));
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (menu ?? []).filter((p) => !q || p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q));
  }, [menu, query]);

  const lines = Object.entries(cart).filter(([, q]) => q > 0);
  const attempt = useAttemptKey([tableId, lines, notes]);
  const total = lines.reduce((sum, [id, q]) => sum + (menu?.find((p) => p.id === id)?.priceCents ?? 0) * q, 0);
  const change = (id: string, delta: number) => setCart((c) => ({ ...c, [id]: Math.max(0, (c[id] ?? 0) + delta) }));

  return (
    <div className="space-y-3">
      <label className="relative block">
        <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar item do cardápio" className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900" />
      </label>

      {menu === null ? <p className="py-6 text-center text-sm text-slate-400">Carregando cardápio…</p> : null}
      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
        {filtered.map((p) => (
          <li key={p.id} className="flex items-center gap-3 p-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-slate-900">{p.name}</p>
              <p className="text-xs text-slate-400">
                {p.category} • {formatCents(p.priceCents)}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {(cart[p.id] ?? 0) > 0 ? (
                <>
                  <button type="button" onClick={() => change(p.id, -1)} className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100" aria-label="Menos">
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="w-5 text-center text-sm font-bold">{cart[p.id]}</span>
                </>
              ) : null}
              <button type="button" onClick={() => change(p.id, 1)} className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-brand-fg" aria-label="Mais">
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </li>
        ))}
      </ul>
      <p className="text-xs text-slate-400">Adicionais e variações: lance pelo app do garçom ou pelo QR. Aqui entram os itens simples.</p>

      <textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} rows={2} placeholder="Observação para a cozinha (ex.: sem cebola)" className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm text-slate-900" />

      <button
        type="button"
        disabled={busy || lines.length === 0}
        onClick={() =>
          void run(
            () => placeTableOrder({ tableId, items: lines.map(([productId, quantity]) => ({ productId, quantity, addons: [] })), notes: notes || null, idempotencyKey: attempt.key }),
            (d) => {
              attempt.renew();
              setCart({});
              setNotes("");
              onPlaced(d.orderNumber);
            },
          )
        }
        className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand text-sm font-extrabold text-brand-fg disabled:opacity-50"
      >
        <Send className="h-4 w-4" /> Enviar para a cozinha {lines.length > 0 ? `• ${formatCents(total)}` : ""}
      </button>
    </div>
  );
}

function CloseTab({
  detail,
  settings,
  busy,
  run,
  onClosed,
  onError,
}: {
  detail: SessionDetail;
  settings: DineInSettings;
  busy: boolean;
  run: Run;
  onClosed: (message: string) => void;
  onError: (message: string | null) => void;
}) {
  const hasFee = detail.serviceFeePct > 0;
  const [applyFee, setApplyFee] = useState(true);
  const [people, setPeople] = useState(detail.guests);
  const [payments, setPayments] = useState<BillPayment[]>([]);

  const bill = useMemo(
    () => calculateBill(detail.orders, { serviceFeePct: detail.serviceFeePct, applyServiceFee: hasFee && applyFee }),
    [detail.orders, detail.serviceFeePct, hasFee, applyFee],
  );
  const paid = payments.reduce((s, p) => s + p.amountCents, 0);
  const missing = Math.max(0, bill.totalCents - paid);
  const per = splitEvenly(bill.totalCents, people);

  const addPayment = (method: BillPayment["method"], amountCents: number) => {
    if (amountCents <= 0) return;
    setPayments((p) => [...p, { method, amountCents }]);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-slate-50 p-3 text-sm">
        <Row label="Consumo" value={formatCents(bill.subtotalCents)} />
        {hasFee ? <Row label={`Serviço (${detail.serviceFeePct}%)`} value={formatCents(bill.serviceFeeCents)} muted /> : null}
        <Row label="Total a pagar" value={formatCents(bill.totalCents)} strong />
      </div>

      {hasFee ? (
        <label className={cn("flex items-center gap-2 text-sm", !settings.serviceFeeOptional && "opacity-60")}>
          <input type="checkbox" checked={applyFee} disabled={!settings.serviceFeeOptional} onChange={(e) => setApplyFee(e.target.checked)} className="h-5 w-5" />
          Cobrar taxa de serviço ({detail.serviceFeePct}%)
        </label>
      ) : null}

      <div className="rounded-xl border border-slate-200 p-3">
        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">Dividir a conta</p>
        <div className="flex items-center gap-2 text-sm">
          <button type="button" onClick={() => setPeople((n) => Math.max(1, n - 1))} className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100" aria-label="Menos pessoas">
            <Minus className="h-4 w-4" />
          </button>
          <span className="w-16 text-center font-bold">{people} pessoa(s)</span>
          <button type="button" onClick={() => setPeople((n) => Math.min(40, n + 1))} className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100" aria-label="Mais pessoas">
            <Plus className="h-4 w-4" />
          </button>
          <span className="ml-auto text-slate-500">
            {people > 1 ? `${formatCents(per[0])} por pessoa` : "conta única"}
          </span>
        </div>
      </div>

      <SplitByItems detail={detail} people={people} applyFee={hasFee && applyFee} onPay={addPayment} />

      <div className="space-y-2">
        <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Pagamentos</p>
        {payments.map((p, i) => (
          <div key={i} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm">
            <span>{METHOD_LABEL[p.method]}</span>
            <span className="flex items-center gap-3 font-bold">
              {formatCents(p.amountCents)}
              <button type="button" onClick={() => setPayments((all) => all.filter((_, j) => j !== i))} className="text-xs font-bold text-red-600">
                remover
              </button>
            </span>
          </div>
        ))}
        {missing > 0 ? (
          <div className="grid grid-cols-3 gap-2">
            {METHODS.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => addPayment(m, people > 1 && missing >= per[0] ? per[0] : missing)}
                className="h-10 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-900"
              >
                + {METHOD_LABEL[m].split(" ")[0]} {formatCents(people > 1 && missing >= per[0] ? per[0] : missing)}
              </button>
            ))}
          </div>
        ) : null}
        <p className={cn("text-sm font-bold", missing > 0 ? "text-brand" : "text-emerald-700")}>
          {missing > 0 ? `Falta ${formatCents(missing)}` : paid > bill.totalCents ? `Troco ${formatCents(paid - bill.totalCents)}` : "Conta paga"}
        </p>
      </div>

      <button
        type="button"
        disabled={busy || (bill.totalCents > 0 && missing > 0)}
        onClick={() => {
          onError(null);
          void run(
            () => closeSession({ sessionId: detail.sessionId, applyServiceFee: hasFee && applyFee, payments, guests: people }),
            (d) => onClosed(`Conta fechada: ${formatCents(d.totalCents)}${d.changeCents > 0 ? ` (troco ${formatCents(d.changeCents)})` : ""}. A mesa ficou a limpar.`),
          );
        }}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 text-sm font-extrabold text-white disabled:opacity-50"
      >
        <Receipt className="h-4 w-4" /> Fechar conta
      </button>
    </div>
  );
}

/**
 * Divisão por itens: cada item é marcado para uma ou mais pessoas (item compartilhado divide igual) e a taxa de serviço
 * acompanha o consumo de cada um. Cada pessoa paga o seu valor direto em uma forma de pagamento (entra na lista abaixo).
 */
function SplitByItems({
  detail,
  people,
  applyFee,
  onPay,
}: {
  detail: SessionDetail;
  people: number;
  applyFee: boolean;
  onPay: (method: BillPayment["method"], amountCents: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [owners, setOwners] = useState<Record<string, number[]>>({});
  const [paid, setPaid] = useState<number[]>([]);

  const items = useMemo(
    () =>
      detail.orders
        .filter((o) => o.status !== "CANCELED")
        .flatMap((o) => o.lines.map((l, i) => ({ id: o.id + ":" + i, label: l.quantity + "x " + l.name, totalCents: l.totalCents }))),
    [detail.orders],
  );
  const split = useMemo(
    () => splitByItems(items.map((i) => ({ id: i.id, totalCents: i.totalCents, persons: (owners[i.id] ?? []).filter((p) => p < people) })), people, { serviceFeePct: detail.serviceFeePct, applyServiceFee: applyFee }),
    [items, owners, people, detail.serviceFeePct, applyFee],
  );

  function toggle(itemId: string, person: number) {
    setOwners((prev) => {
      const current = prev[itemId] ?? [];
      return { ...prev, [itemId]: current.includes(person) ? current.filter((p) => p !== person) : [...current, person] };
    });
  }

  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between text-left text-xs font-bold uppercase tracking-wider text-slate-400">
        Dividir por itens
        <span>{open ? "−" : "+"}</span>
      </button>
      {open ? (
        <div className="mt-3 space-y-3">
          {people < 2 ? <p className="text-xs text-slate-500">Aumente o número de pessoas acima para dividir por itens.</p> : null}
          <ul className="divide-y divide-slate-100">
            {items.map((item) => (
              <li key={item.id} className="space-y-1.5 py-2">
                <p className="flex justify-between text-sm">
                  <span className="min-w-0 truncate">{item.label}</span>
                  <span className="font-semibold">{formatCents(item.totalCents)}</span>
                </p>
                <div className="flex flex-wrap gap-1">
                  {Array.from({ length: people }, (_, p) => {
                    const on = (owners[item.id] ?? []).includes(p);
                    return (
                      <button
                        key={p}
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggle(item.id, p)}
                        className={cn("h-8 min-w-8 rounded-lg px-2 text-xs font-bold", on ? "bg-brand text-brand-fg" : "bg-slate-100 text-slate-500")}
                      >
                        {p + 1}
                      </button>
                    );
                  })}
                </div>
              </li>
            ))}
          </ul>

          {split.unassignedCents > 0 ? <p className="text-xs font-semibold text-red-600">Falta marcar de quem são itens que somam {formatCents(split.unassignedCents)}.</p> : null}

          <ul className="space-y-2">
            {split.shares.map((share, p) => (
              <li key={p} className="rounded-lg bg-slate-50 p-2 text-sm">
                <p className="flex justify-between font-bold">
                  <span>Pessoa {p + 1}</span>
                  <span>{formatCents(share.totalCents)}</span>
                </p>
                {share.serviceFeeCents > 0 ? <p className="text-xs text-slate-500">consumo {formatCents(share.itemsCents)} + serviço {formatCents(share.serviceFeeCents)}</p> : null}
                {share.totalCents > 0 && !paid.includes(p) ? (
                  <div className="mt-1.5 flex gap-1.5">
                    {(["PIX", "CARD_ON_DELIVERY", "CASH"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => {
                          onPay(m, share.totalCents);
                          setPaid((prev) => [...prev, p]);
                        }}
                        className="h-8 flex-1 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-700"
                      >
                        {METHOD_LABEL[m].split(" ")[0]}
                      </button>
                    ))}
                  </div>
                ) : paid.includes(p) ? (
                  <p className="mt-1 text-xs font-semibold text-emerald-600">Lançado nos pagamentos</p>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/** Juntar mesas para grupos grandes: a conta, o garçom e a cozinha continuam os mesmos; pedidos de qualquer mesa entram nela. */
function MergeBlock({
  table,
  allTables,
  sessionId,
  busy,
  run,
}: {
  table: TableBoardRow;
  allTables: TableBoardRow[];
  sessionId: string;
  busy: boolean;
  run: Run;
}) {
  const [picked, setPicked] = useState<string[]>([]);

  if (table.mergedInto) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-200 bg-violet-50 p-3 text-sm text-violet-900">
        <p className="flex items-center gap-1.5 font-bold">
          <Link2 className="h-4 w-4" /> Mesa {table.label} está junta com a mesa {table.mergedInto}
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={() => void run(() => unmergeTableAction({ sessionId, tableId: table.id }).then((r) => (r.ok ? { ok: true as const, data: null } : r)))}
          className="flex h-9 items-center gap-1 rounded-lg border border-violet-300 bg-white px-3 text-xs font-bold disabled:opacity-60"
        >
          <Unlink className="h-3.5 w-3.5" /> Separar esta mesa
        </button>
      </div>
    );
  }

  const candidates = allTables.filter((t) => t.isActive && t.id !== table.id && t.state !== "OCCUPIED");
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 p-3">
      <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">
        <Link2 className="h-3.5 w-3.5" /> Juntar mesas (grupo grande)
      </p>

      {table.mergedWith.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {table.mergedWith.map((m) => (
            <span key={m.id} className="flex items-center gap-1 rounded-lg bg-violet-100 py-1 pl-2.5 pr-1 text-xs font-bold text-violet-900">
              Mesa {m.label}
              <button
                type="button"
                disabled={busy}
                aria-label={"Separar a mesa " + m.label}
                onClick={() => void run(() => unmergeTableAction({ sessionId, tableId: m.id }).then((r) => (r.ok ? { ok: true as const, data: null } : r)))}
                className="flex h-6 w-6 items-center justify-center rounded-md hover:bg-violet-200 disabled:opacity-60"
              >
                <Unlink className="h-3.5 w-3.5" />
              </button>
            </span>
          ))}
        </div>
      ) : null}

      {candidates.length === 0 ? (
        <p className="text-xs text-slate-500">Não há mesa livre para juntar agora.</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-1.5">
            {candidates.map((t) => {
              const on = picked.includes(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(t.id)}
                  className={cn("h-9 min-w-10 rounded-lg px-3 text-xs font-bold", on ? "bg-violet-600 text-white" : "bg-slate-100 text-slate-600")}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            disabled={busy || picked.length === 0}
            onClick={() =>
              void run(
                () => mergeTablesAction({ sessionId, tableIds: picked }).then((r) => (r.ok ? { ok: true as const, data: null } : r)),
                () => setPicked([]),
              )
            }
            className="h-10 w-full rounded-lg bg-violet-600 text-sm font-bold text-white disabled:opacity-50"
          >
            {picked.length > 0 ? "Juntar " + picked.length + (picked.length === 1 ? " mesa" : " mesas") : "Escolha as mesas"}
          </button>
        </>
      )}
    </div>
  );
}
