"use client";

import { Lock, LockOpen } from "lucide-react";
import { useState } from "react";

import { closeMonthAction, reopenMonthAction } from "@/actions/finance-admin";
import { Toast, type ToastState } from "@/components/admin/toast";
import { useRunAction } from "@/components/admin/use-run-action";
import { Button } from "@/components/ui/button";
import { MIN_REOPEN_REASON } from "@/core/finance/closing";

export type ClosingHistoryItem = { action: "CLOSE" | "REOPEN"; month: string; userName: string; reason: string | null; createdAt: string };

const brDate = (iso: string) => iso.split("-").reverse().join("/");
const brWhen = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

/** Fechar/reabrir o mês na DRE. A regra (quando pode) vem do servidor; a trava é aplicada no backend. */
export function ClosingControls({
  month,
  monthLabel,
  closedUntil,
  monthClosed,
  canClose,
  closeHint,
  canReopen,
  history,
}: {
  month: string;
  monthLabel: string;
  closedUntil: string | null;
  monthClosed: boolean;
  canClose: boolean;
  closeHint: string | null;
  canReopen: boolean;
  history: ClosingHistoryItem[];
}) {
  const { run, isPending, error } = useRunAction();
  const [toast, setToast] = useState<ToastState>(null);
  const [confirming, setConfirming] = useState(false);
  const [reopening, setReopening] = useState(false);
  const [reason, setReason] = useState("");

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" aria-label="Fechamento mensal">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
            {monthClosed ? <Lock className="h-4 w-4 text-emerald-700" /> : <LockOpen className="h-4 w-4 text-slate-400" />}
            {monthClosed ? `${monthLabel} está fechado` : `${monthLabel} está aberto`}
          </p>
          <p className="text-xs text-slate-500">
            {closedUntil ? `Lançamentos e estoque com competência até ${brDate(closedUntil)} não aceitam alterações.` : "Nenhum mês fechado ainda. Fechar protege o DRE contra alterações."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!monthClosed && canClose ? (
            <Button disabled={isPending} onClick={() => setConfirming(true)}>
              <Lock className="h-4 w-4" /> Fechar mês
            </Button>
          ) : null}
          {monthClosed && canReopen ? (
            <Button variant="outline" disabled={isPending} onClick={() => setReopening(true)}>
              <LockOpen className="h-4 w-4" /> Reabrir mês
            </Button>
          ) : null}
        </div>
      </div>

      {!monthClosed && !canClose && closeHint ? <p className="text-xs text-slate-500">{closeHint}</p> : null}
      {monthClosed && !canReopen ? <p className="text-xs text-slate-500">Só o último mês fechado pode ser reaberto.</p> : null}

      {confirming ? (
        <div className="space-y-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          <p>
            Fechar <strong>{monthLabel}</strong>? Depois disso ninguém cria, edita ou cancela lançamentos manuais, nem ajusta estoque, com competência até o fim do mês. O dono pode reabrir com motivo registrado.
          </p>
          <div className="flex gap-2">
            <Button
              disabled={isPending}
              onClick={() =>
                run(
                  () => closeMonthAction({ month }),
                  () => {
                    setConfirming(false);
                    setToast({ kind: "success", message: `${monthLabel} fechado.` });
                  },
                )
              }
            >
              Confirmar fechamento
            </Button>
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              Cancelar
            </Button>
          </div>
        </div>
      ) : null}

      {reopening ? (
        <div className="space-y-2 rounded-xl bg-slate-50 p-3">
          <label className="block text-sm font-semibold text-slate-800" htmlFor="reopen-reason">
            Motivo da reabertura (fica na auditoria)
          </label>
          <textarea
            id="reopen-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            className="w-full rounded-lg border border-slate-300 bg-white p-2 text-sm"
            placeholder="Ex.: nota fiscal de compra lançada no mês errado"
          />
          <div className="flex gap-2">
            <Button
              disabled={isPending || reason.trim().length < MIN_REOPEN_REASON}
              onClick={() =>
                run(
                  () => reopenMonthAction({ month, reason }),
                  () => {
                    setReopening(false);
                    setReason("");
                    setToast({ kind: "success", message: `${monthLabel} reaberto.` });
                  },
                )
              }
            >
              Confirmar reabertura
            </Button>
            <Button variant="ghost" onClick={() => setReopening(false)}>
              Cancelar
            </Button>
          </div>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm font-semibold text-red-700">
          {error}
        </p>
      ) : null}

      {history.length > 0 ? (
        <details className="text-xs text-slate-600">
          <summary className="cursor-pointer font-semibold">Histórico de fechamentos</summary>
          <ul className="mt-2 space-y-1">
            {history.map((h, i) => (
              <li key={`${h.createdAt}-${i}`}>
                {brWhen(h.createdAt)} · {h.action === "CLOSE" ? "fechou" : "reabriu"} {h.month} · {h.userName}
                {h.reason ? ` — ${h.reason}` : ""}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </section>
  );
}
