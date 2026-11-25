"use client";

import { ArrowDownLeft, ArrowUpRight, Check, EyeOff, FileUp, Layers, Plus, Undo2 } from "lucide-react";
import { useRef, useState } from "react";

import {
  confirmBatchMatchAction,
  confirmMatchAction,
  createEntryFromTransactionAction,
  ignoreTransactionAction,
  importOfxAction,
  restoreTransactionAction,
} from "@/actions/banking-admin";
import { FormField } from "@/components/admin/form-field";
import { Toast, type ToastState } from "@/components/admin/toast";
import { useRunAction } from "@/components/admin/use-run-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { validateBatchMatch } from "@/core/banking/batch-match";
import { MAX_OFX_BYTES } from "@/core/banking/schemas";
import { cn, formatCents } from "@/lib/utils";

const selectCls = "h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500";
const inputCls = "border-slate-300 bg-white text-slate-900";

export type TxView = {
  id: string;
  bankAccountLabel: string;
  postedDate: string;
  amountCents: number;
  memo: string;
  suggestion: { entryId: string; amountDiffCents: number; businessDayDiff: number; exact: boolean } | null;
};
export type CandidateView = { id: string; description: string; amountCents: number; date: string; direction: "IN" | "OUT"; accountCode: string; accountName: string; status: string };
export type AccountOption = { id: string; code: string; name: string; nature: "CREDIT" | "DEBIT"; nonOperational: boolean };
export type BatchSuggestionView = { entryIds: string[]; sumCents: number; diffCents: number };
export type IgnoredView = { id: string; postedDate: string; amountCents: number; memo: string };

const brDate = (iso: string) => iso.split("-").reverse().join("/");

/** Arquivo do banco: UTF-8 ou, se houver byte inválido, Windows-1252 (mesma regra do servidor). */
function decode(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export function ReconciliationBoard({
  transactions,
  candidates,
  accounts,
  ignored,
  batchSuggestions,
  counts,
  toleranceCents,
  toleranceBps,
}: {
  transactions: TxView[];
  candidates: Record<string, CandidateView>;
  accounts: AccountOption[];
  ignored: IgnoredView[];
  batchSuggestions: Record<string, BatchSuggestionView>;
  counts: { unmatched: number; matched: number; ignored: number };
  toleranceCents: number;
  toleranceBps: number;
}) {
  const { run, isPending, error, setError } = useRunAction();
  const [toast, setToast] = useState<ToastState>(null);
  const [label, setLabel] = useState("");
  const [creating, setCreating] = useState<{ id: string; accountId: string; description: string } | null>(null);
  const [batching, setBatching] = useState<{ txId: string; selected: Set<string> } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_OFX_BYTES) return setError("Arquivo grande demais (máx. 900 KB). Exporte um período menor.");
    const content = decode(await file.arrayBuffer());
    run(
      () => importOfxAction({ content, accountLabel: label || undefined }),
      (r) => {
        const extra = [r.alreadyImported ? `${r.alreadyImported} já importadas` : "", r.invalid ? `${r.invalid} inválidas` : ""].filter(Boolean).join(", ");
        setToast({ kind: "success", message: `${r.inserted} transações importadas em "${r.label}"${extra ? ` (${extra})` : ""}.` });
      },
    );
    if (fileRef.current) fileRef.current.value = "";
  }

  const optionsFor = (tx: TxView) => accounts.filter((a) => a.nonOperational || (tx.amountCents > 0 ? a.nature === "CREDIT" : a.nature === "DEBIT"));

  /** Candidatos do lote: mesmo sentido da transação e até 10 dias de distância. */
  function batchPool(tx: TxView): CandidateView[] {
    const direction = tx.amountCents > 0 ? "IN" : "OUT";
    const t = Date.parse(tx.postedDate + "T00:00:00Z");
    return Object.values(candidates)
      .filter((c) => c.direction === direction && Math.abs(Date.parse(c.date + "T00:00:00Z") - t) <= 10 * 86_400_000)
      .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  }

  function startCreate(tx: TxView) {
    setError(null);
    setCreating({ id: tx.id, accountId: optionsFor(tx)[0]?.id ?? "", description: tx.memo || "Lançamento do extrato" });
  }

  return (
    <div className="space-y-5">
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start">
          <FormField label="Nome da conta (opcional)" hint="Ex.: Sicredi PJ. Vazio usa banco/conta do arquivo." className="sm:w-72">
            <Input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} className={inputCls} />
          </FormField>
          <div className="sm:pt-7">
            <input ref={fileRef} type="file" accept=".ofx,.OFX,text/plain" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
            <Button className="w-full sm:w-auto" disabled={isPending} onClick={() => fileRef.current?.click()}>
              <FileUp className="h-4 w-4" /> Importar extrato OFX
            </Button>
          </div>
        </div>
        <p className="text-xs text-slate-500">
          {counts.unmatched} a conciliar · {counts.matched} conciliadas · {counts.ignored} ignoradas. Reimportar o mesmo extrato não duplica nada.
        </p>
        <form method="get" className="grid grid-cols-2 items-start gap-3 border-t border-slate-100 pt-3 sm:flex sm:flex-wrap sm:items-start">
          <FormField label="Tolerância de taxa (%)" hint="Diferença aceita no valor (antecipação).">
            <Input name="taxa" type="number" min={0} max={20} step={0.01} defaultValue={toleranceBps / 100} className={inputCls} />
          </FormField>
          <FormField label="Tolerância fixa (R$)" hint="Diferença aceita em reais.">
            <Input name="fixo" type="number" min={0} max={1000} step={0.01} defaultValue={toleranceCents / 100} className={inputCls} />
          </FormField>
          <div className="col-span-2 sm:col-span-1 sm:pt-7">
            <Button type="submit" variant="outline" className="w-full sm:w-auto">Recalcular sugestões</Button>
          </div>
        </form>
      </section>

      {error ? (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
          {error}
        </p>
      ) : null}

      {transactions.length === 0 ? (
        <p className="rounded-2xl border-2 border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
          Nenhuma transação pendente. Importe um extrato OFX do seu banco.
        </p>
      ) : (
        <ul className="space-y-3">
          {transactions.map((tx) => {
            const credit = tx.amountCents > 0;
            const match = tx.suggestion ? candidates[tx.suggestion.entryId] : null;
            return (
              <li key={tx.id} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold tabular-nums text-slate-500">
                      {brDate(tx.postedDate)} · {tx.bankAccountLabel}
                    </p>
                    <p className="break-words text-sm font-bold text-slate-900">{tx.memo || "(sem descrição)"}</p>
                  </div>
                  <p className={cn("flex shrink-0 items-center gap-1 text-lg font-extrabold tabular-nums", credit ? "text-emerald-700" : "text-rose-700")}>
                    {credit ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
                    {formatCents(Math.abs(tx.amountCents))}
                  </p>
                </div>

                {match && tx.suggestion ? (
                  <div className="rounded-xl bg-emerald-50 p-3 text-sm">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-800">
                      Sugestão {tx.suggestion.exact ? "(valor exato)" : `(diferença de ${formatCents(Math.abs(tx.suggestion.amountDiffCents))})`}
                    </p>
                    <p className="font-semibold text-slate-900">{match.description}</p>
                    <p className="text-xs text-slate-600">
                      {match.accountCode} {match.accountName} · {brDate(match.date)} · {formatCents(match.amountCents)} ·{" "}
                      {match.status === "SETTLED" ? "já liquidado" : "pendente"}
                      {tx.suggestion.businessDayDiff > 0 ? ` · ${tx.suggestion.businessDayDiff} dia(s) útil(eis) de diferença` : ""}
                    </p>
                    <Button
                      className="mt-2 h-9 px-3 text-xs"
                      disabled={isPending}
                      onClick={() =>
                        run(
                          () => confirmMatchAction({ transactionId: tx.id, entryId: match.id }),
                          () => setToast({ kind: "success", message: "Conciliado e liquidado." }),
                        )
                      }
                    >
                      <Check className="h-3.5 w-3.5" /> Confirmar conciliação
                    </Button>
                  </div>
                ) : batchSuggestions[tx.id] ? (
                  <div className="rounded-xl bg-sky-50 p-3 text-sm">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-sky-800">Sugestão de lote</p>
                    <p className="text-slate-800">
                      {batchSuggestions[tx.id].entryIds.length} lançamentos somam {formatCents(batchSuggestions[tx.id].sumCents)}
                      {batchSuggestions[tx.id].diffCents !== 0 ? " (diferença de " + formatCents(Math.abs(batchSuggestions[tx.id].diffCents)) + ")" : " (valor exato)"}. Toque em "Casar vários lançamentos" para conferir e confirmar.
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">Nenhum lançamento compatível. Crie um lançamento direto do extrato ou ignore.</p>
                )}

                {batching?.txId === tx.id
                  ? (() => {
                      const pool = batchPool(tx);
                      const chosen = pool.filter((c) => batching.selected.has(c.id));
                      const check = validateBatchMatch({ txAmountCents: tx.amountCents, entries: chosen, toleranceCents, toleranceBps });
                      return (
                        <div className="space-y-2 rounded-xl border border-sky-200 bg-sky-50 p-3">
                          <p className="text-xs font-bold uppercase tracking-wide text-sky-800">Casar vários lançamentos com este repasse</p>
                          {pool.length === 0 ? <p className="text-sm text-slate-600">Nenhum lançamento pendente compatível por perto.</p> : null}
                          <ul className="max-h-64 space-y-1 overflow-y-auto">
                            {pool.map((c) => (
                              <li key={c.id}>
                                <label className="flex items-start gap-3 rounded-lg bg-white px-2 py-1.5 text-sm">
                                  <input
                                    type="checkbox"
                                    className="mt-1 h-4 w-4"
                                    checked={batching.selected.has(c.id)}
                                    onChange={(e) => {
                                      const next = new Set(batching.selected);
                                      if (e.target.checked) next.add(c.id);
                                      else next.delete(c.id);
                                      setBatching({ txId: tx.id, selected: next });
                                    }}
                                  />
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate font-semibold">{c.description}</span>
                                    <span className="block text-xs text-slate-500">
                                      {brDate(c.date)} · {c.accountCode} · {c.status === "SETTLED" ? "liquidado" : "pendente"}
                                    </span>
                                  </span>
                                  <span className="shrink-0 font-bold tabular-nums">{formatCents(c.amountCents)}</span>
                                </label>
                              </li>
                            ))}
                          </ul>
                          <p className="text-sm">
                            <strong>{chosen.length}</strong> selecionado(s) · soma <strong>{formatCents(check.sumCents)}</strong> · extrato <strong>{formatCents(Math.abs(tx.amountCents))}</strong> · diferença{" "}
                            <strong className={cn(check.ok ? "text-emerald-700" : "text-rose-700")}>{formatCents(Math.abs(check.diffCents))}</strong>
                          </p>
                          {chosen.length > 0 && !check.ok ? <p className="text-xs font-semibold text-rose-700">{check.message}</p> : null}
                          <div className="flex gap-2">
                            <Button
                              className="h-9 px-3 text-xs"
                              disabled={isPending || !check.ok}
                              onClick={() =>
                                run(
                                  () => confirmBatchMatchAction({ transactionId: tx.id, entryIds: chosen.map((c) => c.id), toleranceCents, toleranceBps }),
                                  () => {
                                    setBatching(null);
                                    setToast({ kind: "success", message: chosen.length + " lançamentos conciliados com o repasse." });
                                  },
                                )
                              }
                            >
                              <Check className="h-3.5 w-3.5" /> Confirmar lote
                            </Button>
                            <Button variant="ghost" className="h-9 px-3 text-xs" onClick={() => setBatching(null)}>
                              Cancelar
                            </Button>
                          </div>
                        </div>
                      );
                    })()
                  : null}

                {creating?.id === tx.id ? (
                  <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="grid gap-2 sm:grid-cols-2">
                      <FormField label="Conta">
                        <select className={selectCls} value={creating.accountId} onChange={(e) => setCreating({ ...creating, accountId: e.target.value })}>
                          {optionsFor(tx).map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.code} — {a.name}
                            </option>
                          ))}
                        </select>
                      </FormField>
                      <FormField label="Descrição">
                        <Input value={creating.description} maxLength={200} onChange={(e) => setCreating({ ...creating, description: e.target.value })} className={inputCls} />
                      </FormField>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        className="h-9 px-3 text-xs"
                        disabled={isPending || !creating.accountId || !creating.description.trim()}
                        onClick={() =>
                          run(
                            () => createEntryFromTransactionAction({ transactionId: tx.id, accountId: creating.accountId, description: creating.description }),
                            () => {
                              setCreating(null);
                              setToast({ kind: "success", message: "Lançamento criado e conciliado." });
                            },
                          )
                        }
                      >
                        <Plus className="h-3.5 w-3.5" /> Criar lançamento
                      </Button>
                      <Button variant="ghost" className="h-9 px-3 text-xs" onClick={() => setCreating(null)}>
                        Cancelar
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      className="h-9 px-3 text-xs"
                      disabled={isPending}
                      onClick={() => setBatching({ txId: tx.id, selected: new Set(batchSuggestions[tx.id]?.entryIds ?? []) })}
                    >
                      <Layers className="h-3.5 w-3.5" /> Casar vários lançamentos
                    </Button>
                    <Button variant="outline" className="h-9 px-3 text-xs" disabled={isPending} onClick={() => startCreate(tx)}>
                      <Plus className="h-3.5 w-3.5" /> Criar lançamento do extrato
                    </Button>
                    <Button
                      variant="ghost"
                      className="h-9 px-3 text-xs"
                      disabled={isPending}
                      onClick={() => run(() => ignoreTransactionAction({ transactionId: tx.id }), () => setToast({ kind: "success", message: "Transação ignorada." }))}
                    >
                      <EyeOff className="h-3.5 w-3.5" /> Ignorar
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {ignored.length > 0 ? (
        <details className="rounded-2xl border border-slate-200 bg-white p-4">
          <summary className="cursor-pointer text-sm font-bold text-slate-700">Ignoradas ({ignored.length})</summary>
          <ul className="mt-3 divide-y divide-slate-100">
            {ignored.map((tx) => (
              <li key={tx.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0 truncate">
                  {brDate(tx.postedDate)} · {tx.memo || "(sem descrição)"} · {formatCents(tx.amountCents)}
                </span>
                <Button variant="ghost" className="h-8 px-2 text-xs" disabled={isPending} onClick={() => run(() => restoreTransactionAction({ transactionId: tx.id }))}>
                  <Undo2 className="h-3.5 w-3.5" /> Desfazer
                </Button>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
