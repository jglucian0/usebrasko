"use client";

import { History, Printer, RefreshCw } from "lucide-react";
import { useState } from "react";

import type { CashRegisterView } from "@/actions/finance-admin";
import { FormField } from "@/components/admin/form-field";
import { centsToReais, reaisToCents } from "@/components/admin/money";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatShiftDuration } from "@/core/finance/cash-register";
import { cn, formatCents } from "@/lib/utils";

/* Conteúdo do modal "Caixa" (apresentação pura: as ações e o estado de carregamento vêm de fora). */

const inputCls = "h-11 rounded-xl border-slate-200 bg-white";
const selectCls = "h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm";

export const CASH_RECEIPT_ID = "cash-receipt";

export function formatRegisterDateTime(iso: string): string {
  const parts = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("day")}/${get("month")}/${get("year")} ${get("hour")}:${get("minute")}`;
}

export type CashPanelActions = {
  busy: boolean;
  onRefresh: () => void;
  onOpen: (openingCents: number, notes: string) => void;
  onSupply: (cents: number, reason: string) => void;
  onWithdraw: (cents: number, reason: string, accountId: string) => void;
  onClose: (countedCents: number, notes: string) => void;
  onPrint: () => void;
};

type Mode = "main" | "supply" | "withdraw" | "close" | "history";

export function CashRegisterPanel({
  view,
  storeName,
  now,
  error,
  actions,
}: {
  view: CashRegisterView;
  storeName: string;
  now: number;
  error?: string | null;
  actions: CashPanelActions;
}) {
  const [mode, setMode] = useState<Mode>("main");
  const shift = view.drawer.shift;

  return (
    <div className="space-y-4 p-5 pt-6">
      {view.isOpen && shift ? (
        <OpenRegister view={view} storeName={storeName} now={now} mode={mode} setMode={setMode} error={error} actions={actions} />
      ) : (
        <ClosedRegister view={view} error={error} actions={actions} onHistory={() => setMode(mode === "history" ? "main" : "history")} showHistory={mode === "history"} />
      )}
    </div>
  );
}

/* ------------------------------ Estado A: fechado ------------------------------ */

function ClosedRegister({
  view,
  error,
  actions,
  onHistory,
  showHistory,
}: {
  view: CashRegisterView;
  error?: string | null;
  actions: CashPanelActions;
  onHistory: () => void;
  showHistory: boolean;
}) {
  const [opening, setOpening] = useState("");
  const [notes, setNotes] = useState("");
  const closedToday = view.drawer.shift?.closed ?? false;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    actions.onOpen(reaisToCents(opening) ?? 0, notes);
  }

  return (
    <>
      <div className="flex items-center justify-between gap-2 pr-10">
        <h2 className="text-lg font-extrabold">Abrir Caixa</h2>
        <Button type="button" size="sm" variant="outline" className="border-slate-200 bg-white text-slate-700" onClick={onHistory}>
          <History className="h-4 w-4" /> Histórico
        </Button>
      </div>
      {closedToday ? (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">O caixa de hoje já foi fechado e não pode ser reaberto. Um novo turno abre amanhã.</p>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <p className="text-sm text-slate-500">
            Operador: <strong className="text-slate-800">{view.operatorName}</strong>
          </p>
          <FormField label="Saldo inicial (fundo de troco)" prefix="R$">
            <Input className={inputCls} inputMode="decimal" value={opening} onChange={(e) => setOpening(e.target.value)} placeholder="0,00" aria-label="Saldo inicial" />
          </FormField>
          <FormField label="Observação (opcional)">
            <Input className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} />
          </FormField>
          {error ? <p role="alert" className="text-sm font-semibold text-rose-700">{error}</p> : null}
          <Button type="submit" disabled={actions.busy} className="h-11 w-full bg-[#FF5A1F] text-white hover:bg-[#E04A12]">
            {actions.busy ? "Abrindo…" : "Abrir Caixa"}
          </Button>
        </form>
      )}
      {showHistory ? <HistoryList rows={view.history} /> : null}
    </>
  );
}

function HistoryList({ rows }: { rows: CashRegisterView["history"] }) {
  if (rows.length === 0) return <p className="text-sm text-slate-500">Nenhum fechamento anterior.</p>;
  return (
    <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 text-sm">
      {rows.map((r) => {
        const diff = r.countedCents === null ? null : r.countedCents;
        return (
          <li key={r.id} className="flex items-center justify-between gap-3 p-3">
            <span>
              <span className="block font-semibold">{r.shiftDate.split("-").reverse().join("/")}</span>
              <span className="text-xs text-slate-500">
                {formatRegisterDateTime(r.openedAt)} → {formatRegisterDateTime(r.closedAt)} · {r.openedByName ?? "—"}
              </span>
            </span>
            <span className="text-right text-xs text-slate-500">
              Abertura {formatCents(r.openingCents)}
              {diff !== null ? <span className="block font-semibold text-slate-800">Contado {formatCents(diff)}</span> : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/* ------------------------------ Estado B: aberto ------------------------------ */

function OpenRegister({
  view,
  storeName,
  now,
  mode,
  setMode,
  error,
  actions,
}: {
  view: CashRegisterView;
  storeName: string;
  now: number;
  mode: Mode;
  setMode: (m: Mode) => void;
  error?: string | null;
  actions: CashPanelActions;
}) {
  const { drawer } = view;
  const shift = drawer.shift!;
  const { summary } = drawer;

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 pr-10">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-sm font-bold text-emerald-700">
          <span className="h-2 w-2 rounded-full bg-[#10B981]" /> Caixa aberto
        </span>
        <Button type="button" size="sm" variant="outline" className="border-slate-200 bg-white text-slate-700" onClick={actions.onRefresh} disabled={actions.busy}>
          <RefreshCw className={cn("h-4 w-4", actions.busy && "animate-spin")} /> Atualizar
        </Button>
        <Button type="button" size="sm" variant="outline" className="border-slate-200 bg-white text-slate-700" onClick={() => setMode(mode === "history" ? "main" : "history")}>
          <History className="h-4 w-4" /> Histórico
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="space-y-3">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-slate-500">Status</dt>
            <dd className="text-right font-semibold text-emerald-700">Aberto</dd>
            <dt className="text-slate-500">Aberto em</dt>
            <dd className="text-right font-semibold tabular-nums">{formatRegisterDateTime(shift.openedAt)}</dd>
            <dt className="text-slate-500">Aberto por</dt>
            <dd className="text-right font-semibold">{shift.openedByName ?? "—"}</dd>
            <dt className="text-slate-500">Duração</dt>
            <dd className="text-right font-semibold tabular-nums">{formatShiftDuration(now - new Date(shift.openedAt).getTime())}</dd>
            <dt className="border-t border-slate-200 pt-2 text-slate-500">Total de pedidos</dt>
            <dd className="border-t border-slate-200 pt-2 text-right font-semibold tabular-nums">{summary.ordersCount}</dd>
            <dt className="text-slate-500">Valor total dos pedidos</dt>
            <dd className="text-right font-semibold tabular-nums">{formatCents(summary.ordersTotalCents)}</dd>
            <dt className="text-slate-500">Total de saídas</dt>
            <dd className="text-right font-semibold tabular-nums">{formatCents(summary.outflowCents)}</dd>
          </dl>
          {mode === "history" ? <HistoryList rows={view.history} /> : null}
        </section>

        <section className="space-y-2">
          <CashReceipt storeName={storeName} view={view} title="Caixa em funcionamento" />
          <Button type="button" size="sm" variant="outline" className="border-slate-200 bg-white text-slate-700" onClick={actions.onPrint}>
            <Printer className="h-4 w-4" /> Imprimir comprovante
          </Button>
        </section>
      </div>

      {error ? <p role="alert" className="text-sm font-semibold text-rose-700">{error}</p> : null}

      {mode === "supply" ? (
        <MovementForm key="supply" kind="supply" actions={actions} onCancel={() => setMode("main")} />
      ) : mode === "withdraw" ? (
        <MovementForm key="withdraw" kind="withdraw" view={view} actions={actions} onCancel={() => setMode("main")} />
      ) : mode === "close" ? (
        <CloseForm view={view} actions={actions} onCancel={() => setMode("main")} />
      ) : (
        <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
          <Button type="button" variant="outline" className="border-slate-200 bg-white text-slate-700" onClick={() => setMode("supply")}>
            + Adicionar entrada
          </Button>
          <Button type="button" variant="outline" className="border-slate-200 bg-white text-slate-700" onClick={() => setMode("withdraw")}>
            − Adicionar saída
          </Button>
          <Button type="button" className="ml-auto bg-[#FF5A1F] text-white hover:bg-[#E04A12]" onClick={() => setMode("close")}>
            Fechar caixa
          </Button>
        </div>
      )}
    </>
  );
}

function MovementForm({
  kind,
  view,
  actions,
  onCancel,
}: {
  kind: "supply" | "withdraw";
  view?: CashRegisterView;
  actions: CashPanelActions;
  onCancel: () => void;
}) {
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [accountId, setAccountId] = useState(view?.defaultAccountId ?? "");
  const [localError, setLocalError] = useState<string | null>(null);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const cents = reaisToCents(amount);
    if (!cents) return setLocalError("Informe um valor maior que zero.");
    if (reason.trim().length < 2) return setLocalError("Informe o motivo.");
    if (kind === "withdraw" && !accountId) return setLocalError("Escolha a conta da despesa.");
    setLocalError(null);
    if (kind === "supply") actions.onSupply(cents, reason.trim());
    else actions.onWithdraw(cents, reason.trim(), accountId);
  }

  return (
    <form onSubmit={submit} className="space-y-3 border-t border-slate-100 pt-4">
      <p className="text-sm font-bold">{kind === "supply" ? "Adicionar entrada (suprimento em dinheiro)" : "Adicionar saída (sangria / despesa em dinheiro)"}</p>
      {kind === "withdraw" && view ? (
        <select className={selectCls} value={accountId} onChange={(e) => setAccountId(e.target.value)} aria-label="Conta da despesa">
          {view.expenseAccounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.code} {a.name}
            </option>
          ))}
        </select>
      ) : null}
      <div className="grid gap-2 sm:grid-cols-[8rem_1fr]">
        <FormField label="Valor" prefix="R$">
          <Input className={inputCls} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" aria-label="Valor" />
        </FormField>
        <FormField label="Motivo">
          <Input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} aria-label="Motivo" />
        </FormField>
      </div>
      {localError ? <p role="alert" className="text-sm font-semibold text-rose-700">{localError}</p> : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={actions.busy} className="bg-[#FF5A1F] text-white hover:bg-[#E04A12]">
          {kind === "supply" ? "Registrar entrada" : "Registrar saída"}
        </Button>
        <Button type="button" variant="outline" className="border-slate-200 bg-white text-slate-700" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}

function CloseForm({ view, actions, onCancel }: { view: CashRegisterView; actions: CashPanelActions; onCancel: () => void }) {
  const { summary } = view.drawer;
  const [counted, setCounted] = useState(centsToReais(summary.cashInDrawerCents));
  const [notes, setNotes] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const countedCents = reaisToCents(counted);
  const diff = countedCents === null ? null : countedCents - summary.cashInDrawerCents;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (countedCents === null) return setLocalError("Informe o dinheiro contado na gaveta.");
    setLocalError(null);
    actions.onClose(countedCents, notes);
  }

  return (
    <form onSubmit={submit} className="space-y-3 border-t border-slate-100 pt-4">
      <p className="text-sm font-bold">Fechar caixa: confira o resumo final</p>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 rounded-xl bg-slate-50 p-3 text-sm">
        <dt className="text-slate-500">Saldo final (todas as entradas − saídas)</dt>
        <dd className="text-right font-semibold tabular-nums">{formatCents(summary.finalBalanceCents)}</dd>
        <dt className="text-slate-500">Esperado em dinheiro na gaveta</dt>
        <dd className="text-right font-extrabold tabular-nums">{formatCents(summary.cashInDrawerCents)}</dd>
      </dl>
      <FormField label="Dinheiro contado na gaveta" prefix="R$">
        <Input className={inputCls} inputMode="decimal" value={counted} onChange={(e) => setCounted(e.target.value)} aria-label="Dinheiro contado" />
      </FormField>
      {diff !== null && diff !== 0 ? (
        <p className="text-sm font-semibold text-rose-700">
          {diff > 0 ? "Sobra" : "Falta"} {formatCents(Math.abs(diff))} em relação ao esperado.
        </p>
      ) : diff === 0 ? (
        <p className="text-sm font-semibold text-emerald-700">Bateu certinho.</p>
      ) : null}
      <FormField label="Observação (opcional)">
        <Input className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} />
      </FormField>
      <p className="text-xs text-slate-500">Depois de fechado, o caixa do dia não pode ser reaberto.</p>
      {localError ? <p role="alert" className="text-sm font-semibold text-rose-700">{localError}</p> : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={actions.busy} className="bg-[#FF5A1F] text-white hover:bg-[#E04A12]">
          {actions.busy ? "Fechando…" : "Confirmar fechamento"}
        </Button>
        <Button type="button" variant="outline" className="border-slate-200 bg-white text-slate-700" onClick={onCancel}>
          Voltar
        </Button>
      </div>
    </form>
  );
}

/* ------------------------------ comprovante térmico ------------------------------ */

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn("flex justify-between gap-2", strong && "font-bold")}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

export function CashReceipt({ storeName, view, title }: { storeName: string; view: CashRegisterView; title: string }) {
  const { drawer } = view;
  const shift = drawer.shift;
  const { summary } = drawer;
  return (
    <div id={CASH_RECEIPT_ID} className="space-y-1 rounded-xl border border-slate-200 bg-zinc-50 p-4 font-mono text-xs text-slate-800">
      <p className="text-center text-sm font-bold uppercase">{storeName}</p>
      <p className="text-center">{title}</p>
      {shift ? <p className="text-center">Abertura: {formatRegisterDateTime(shift.openedAt)}</p> : null}
      <hr className="my-2 border-dashed border-slate-300" />
      <Row label="(+) SALDO INICIAL" value={formatCents(shift?.openingCents ?? 0)} />
      <p className="pt-1 font-bold">(+) ENTRADAS NO CAIXA</p>
      {summary.lines.map((l) => (
        <Row key={l.method} label={`  ${l.label} (${l.count})`} value={formatCents(l.totalCents)} />
      ))}
      <Row label="  Suprimentos" value={formatCents(drawer.suppliesCents)} />
      <Row label="TOTAL ENTRADAS" value={formatCents(summary.inflowCents)} strong />
      <p className="pt-1 font-bold">(-) SAÍDAS DO CAIXA</p>
      {drawer.withdrawals.length === 0 ? <p className="text-slate-500">  Nenhuma saída</p> : null}
      {drawer.withdrawals.map((w) => (
        <Row key={w.id} label={`  ${w.description}`} value={formatCents(w.amountCents)} />
      ))}
      <Row label="TOTAL SAÍDAS" value={formatCents(summary.outflowCents)} strong />
      <hr className="my-2 border-dashed border-slate-300" />
      <Row label="(=) SALDO FINAL" value={formatCents(summary.finalBalanceCents)} strong />
      <Row label="Somente dinheiro em gaveta" value={formatCents(summary.cashInDrawerCents)} strong />
    </div>
  );
}
