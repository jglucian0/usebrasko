"use client";

import { Pencil, Plus, Trash2, Wallet } from "lucide-react";
import { useMemo, useState } from "react";

import {
  addWithdrawal,
  cancelEntry,
  closeShift,
  createEntry,
  openShift,
  saveInventory,
  updateEntry,
} from "@/actions/finance-admin";
import { centsToReais, reaisToCents } from "@/components/admin/money";
import { ReceiptUploadButton } from "@/components/admin/inventory/receipt-upload";
import { Toast, type ToastState } from "@/components/admin/toast";
import { useRunAction } from "@/components/admin/use-run-action";
import { FormField } from "@/components/admin/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import type { FinancePaymentMethod } from "@/core/finance/chart-of-accounts";
import type { EntryRow } from "@/infra/finance/ledger";
import type { DrawerView } from "@/infra/finance/drawer";
import { cn, formatCents } from "@/lib/utils";

const selectCls = "h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand";
const inputCls = "border-slate-300 bg-white text-slate-900";

const METHODS: { value: FinancePaymentMethod; label: string }[] = [
  { value: "PIX", label: "PIX" },
  { value: "TRANSFER", label: "Transferência" },
  { value: "BOLETO", label: "Boleto" },
  { value: "CASH", label: "Dinheiro" },
  { value: "DEBIT_CARD", label: "Cartão de débito" },
  { value: "CREDIT_CARD", label: "Cartão de crédito" },
];
const METHOD_LABEL = Object.fromEntries(METHODS.map((m) => [m.value, m.label]));
const STATUS_LABEL = { PENDING: "Pendente", SETTLED: "Liquidado", CANCELLED: "Cancelado" } as const;
const STATUS_TONE = {
  PENDING: "bg-amber-50 text-brand",
  SETTLED: "bg-emerald-50 text-emerald-700",
  CANCELLED: "bg-slate-100 text-slate-500 line-through",
} as const;
const SOURCE_LABEL: Record<string, string> = {
  ORDER: "Pedido",
  ORDER_REFUND: "Estorno",
  PAYMENT_FEE: "Taxa de pagamento",
  MOTOBOY_SETTLEMENT: "Entregador",
  WAITER_SETTLEMENT: "Garçom",
  PURCHASE_MANUAL: "Compra",
  NFE_XML: "NF-e",
  RECEIPT: "Notinha",
  EXPENSE_MANUAL: "Despesa",
  CASH_DRAWER: "Caixa",
};

const brDate = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "—");

export type AccountOption = { id: string; code: string; name: string; nature: "CREDIT" | "DEBIT" };

type Draft = {
  id: string | null;
  sourceType: "EXPENSE_MANUAL" | "PURCHASE_MANUAL";
  accountId: string;
  description: string;
  amount: string;
  competenceDate: string;
  paid: boolean;
  settlementDate: string;
  paymentMethod: FinancePaymentMethod;
};

function emptyDraft(today: string, month: string, accountId: string, sourceType: Draft["sourceType"]): Draft {
  const date = today.startsWith(month) ? today : `${month}-01`;
  return { id: null, sourceType, accountId, description: "", amount: "", competenceDate: date, paid: true, settlementDate: date, paymentMethod: "PIX" };
}

export function EntriesManager({
  month,
  today,
  accounts,
  entries,
  closingStockCents,
  stockNotes,
  stockValueCents,
  drawer,
}: {
  month: string;
  today: string;
  accounts: AccountOption[];
  entries: EntryRow[];
  closingStockCents: number | null;
  stockNotes: string | null;
  /** Valor do estoque permanente hoje (saldo × custo médio), para sugerir como estoque final. */
  stockValueCents: number;
  drawer: DrawerView;
}) {
  const { run, isPending } = useRunAction();
  const [toast, setToast] = useState<ToastState>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [filterAccount, setFilterAccount] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterText, setFilterText] = useState("");

  const expenseAccounts = useMemo(() => accounts.filter((a) => a.nature === "DEBIT"), [accounts]);
  const accountById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);

  const visible = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return entries.filter(
      (e) =>
        (!filterAccount || e.accountId === filterAccount) &&
        (!filterStatus || e.status === filterStatus) &&
        (!q || e.description.toLowerCase().includes(q) || e.accountName.toLowerCase().includes(q)),
    );
  }, [entries, filterAccount, filterStatus, filterText]);

  const totals = useMemo(() => {
    let credit = 0;
    let debit = 0;
    for (const e of visible) {
      if (e.status === "CANCELLED") continue;
      if (e.nature === "CREDIT") credit += e.amountCents;
      else debit += e.amountCents;
    }
    return { credit, debit };
  }, [visible]);

  function openNew(sourceType: Draft["sourceType"]) {
    setFormError(null);
    setDraft(emptyDraft(today, month, expenseAccounts[0]?.id ?? "", sourceType));
  }

  function openEdit(e: EntryRow) {
    setFormError(null);
    setDraft({
      id: e.id,
      sourceType: e.sourceType === "PURCHASE_MANUAL" ? "PURCHASE_MANUAL" : "EXPENSE_MANUAL",
      accountId: e.accountId,
      description: e.description,
      amount: centsToReais(e.amountCents),
      competenceDate: e.competenceDate,
      paid: e.settlementDate !== null,
      settlementDate: e.settlementDate ?? e.competenceDate,
      paymentMethod: (e.paymentMethod as FinancePaymentMethod | null) ?? "PIX",
    });
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!draft) return;
    const cents = reaisToCents(draft.amount);
    if (!cents) return setFormError("Informe um valor maior que zero.");
    const entry = {
      accountId: draft.accountId,
      description: draft.description,
      amountCents: cents,
      competenceDate: draft.competenceDate,
      settlementDate: draft.paid ? draft.settlementDate : null,
      paymentMethod: draft.paid ? draft.paymentMethod : null,
      sourceType: draft.sourceType,
    };
    run(
      async () => {
        const result = draft.id ? await updateEntry({ id: draft.id, entry }) : await createEntry(entry);
        if (!result.ok) setFormError(result.error);
        return result;
      },
      () => {
        setDraft(null);
        setToast({ kind: "success", message: draft.id ? "Lançamento atualizado." : "Lançamento criado." });
      },
    );
  }

  function remove(e: EntryRow) {
    if (!window.confirm(`Cancelar o lançamento "${e.description}"? Ele sai da DRE e fica no histórico como cancelado.`)) return;
    run(
      async () => cancelEntry({ id: e.id }),
      () => setToast({ kind: "success", message: "Lançamento cancelado." }),
    );
  }

  return (
    <div className="space-y-6">
      <Toast toast={toast} onDismiss={() => setToast(null)} />

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" onClick={() => openNew("EXPENSE_MANUAL")} disabled={expenseAccounts.length === 0}>
          <Plus className="h-4 w-4" /> Lançar despesa
        </Button>
        <Button type="button" variant="outline" className="border-slate-200 bg-white text-slate-700" onClick={() => openNew("PURCHASE_MANUAL")} disabled={expenseAccounts.length === 0}>
          <Plus className="h-4 w-4" /> Compra de insumos
        </Button>
        <ReceiptUploadButton variant="outline" />
      </div>

      <section className="rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        <div className="flex flex-wrap items-end gap-3 border-b border-slate-200 p-4">
          <FormField label="Conta" className="w-56">
            <select className={selectCls} value={filterAccount} onChange={(e) => setFilterAccount(e.target.value)}>
              <option value="">Todas</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} {a.name}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="Status" className="w-40">
            <select className={selectCls} value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
              <option value="">Todos</option>
              <option value="SETTLED">Liquidado</option>
              <option value="PENDING">Pendente</option>
              <option value="CANCELLED">Cancelado</option>
            </select>
          </FormField>
          <FormField label="Buscar" className="min-w-48 flex-1">
            <Input className={inputCls} placeholder="Descrição ou conta" value={filterText} onChange={(e) => setFilterText(e.target.value)} />
          </FormField>
        </div>

        {visible.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-500">Nenhum lançamento neste mês com esses filtros.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-2 font-semibold">Competência</th>
                  <th className="px-2 py-2 font-semibold">Caixa</th>
                  <th className="px-2 py-2 font-semibold">Conta</th>
                  <th className="px-2 py-2 font-semibold">Descrição</th>
                  <th className="px-2 py-2 font-semibold">Origem</th>
                  <th className="px-2 py-2 font-semibold">Status</th>
                  <th className="px-2 py-2 text-right font-semibold">Valor</th>
                  <th className="w-20 px-2 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visible.map((e) => (
                  <tr key={e.id} className={cn(e.status === "CANCELLED" && "opacity-50")}>
                    <td className="px-4 py-2 tabular-nums">{brDate(e.competenceDate)}</td>
                    <td className="px-2 py-2 tabular-nums">{brDate(e.settlementDate)}</td>
                    <td className="px-2 py-2">
                      <span className="tabular-nums text-slate-400">{e.accountCode}</span> {e.accountName}
                    </td>
                    <td className="max-w-64 truncate px-2 py-2" title={e.description}>
                      {e.description}
                      {e.paymentMethod ? <span className="ml-1 text-xs text-slate-400">· {METHOD_LABEL[e.paymentMethod] ?? e.paymentMethod}</span> : null}
                    </td>
                    <td className="px-2 py-2 text-xs text-slate-500">{SOURCE_LABEL[e.sourceType] ?? e.sourceType}</td>
                    <td className="px-2 py-2">
                      <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", STATUS_TONE[e.status])}>{STATUS_LABEL[e.status]}</span>
                    </td>
                    <td className={cn("px-2 py-2 text-right font-semibold tabular-nums", e.nature === "CREDIT" ? "text-emerald-700" : "text-slate-800")}>
                      {e.nature === "CREDIT" ? "+" : "−"} {formatCents(e.amountCents)}
                    </td>
                    <td className="px-2 py-2 text-right">
                      {e.editable ? (
                        <span className="inline-flex gap-1">
                          <button type="button" aria-label="Editar" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" onClick={() => openEdit(e)}>
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button type="button" aria-label="Cancelar lançamento" className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50" onClick={() => remove(e)}>
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t border-slate-200 bg-slate-50 text-xs font-semibold">
                <tr>
                  <td colSpan={6} className="px-4 py-2 text-right text-slate-500">
                    Entradas {formatCents(totals.credit)} · Saídas {formatCents(totals.debit)}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums">{formatCents(totals.credit - totals.debit)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <InventoryCard month={month} closingStockCents={closingStockCents} notes={stockNotes} stockValueCents={stockValueCents} onToast={setToast} />
        <DrawerCard drawer={drawer} expenseAccounts={expenseAccounts} onToast={setToast} />
      </div>

      <Sheet open={draft !== null} onOpenChange={(open) => !open && setDraft(null)} title="Lançamento" side="right">
        {draft ? (
          <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
            <div className="space-y-4 overflow-y-auto p-5 pt-14">
              <h2 className="text-lg font-extrabold">
                {draft.id ? "Editar lançamento" : draft.sourceType === "PURCHASE_MANUAL" ? "Compra de insumos" : "Lançar despesa"}
              </h2>
              <FormField label="Conta">
                <select className={selectCls} value={draft.accountId} onChange={(e) => setDraft({ ...draft, accountId: e.target.value })} required>
                  {(draft.id ? accounts : expenseAccounts).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.code} {a.name}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField label="Descrição">
                <Input className={inputCls} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder="Ex.: Aluguel de maio" required maxLength={200} />
              </FormField>
              <FormField label="Valor" prefix="R$">
                <Input className={inputCls} inputMode="decimal" value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} placeholder="0,00" required />
              </FormField>
              <FormField label="Data de competência" hint="Quando o gasto aconteceu (define o mês na DRE por competência).">
                <Input className={inputCls} type="date" value={draft.competenceDate} onChange={(e) => setDraft({ ...draft, competenceDate: e.target.value })} required />
              </FormField>
              <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={draft.paid} onChange={(e) => setDraft({ ...draft, paid: e.target.checked })} className="h-4 w-4 accent-brand" />
                Já foi pago
              </label>
              {draft.paid ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormField label="Data do pagamento" hint="Define o mês no regime de caixa.">
                    <Input className={inputCls} type="date" value={draft.settlementDate} onChange={(e) => setDraft({ ...draft, settlementDate: e.target.value })} required />
                  </FormField>
                  <FormField label="Forma de pagamento">
                    <select className={selectCls} value={draft.paymentMethod} onChange={(e) => setDraft({ ...draft, paymentMethod: e.target.value as FinancePaymentMethod })}>
                      {METHODS.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </FormField>
                </div>
              ) : null}
              {draft.accountId && accountById.get(draft.accountId)?.nature === "CREDIT" ? (
                <p className="text-xs text-slate-500">Esta conta é de natureza crédito: o valor soma ao resultado.</p>
              ) : null}
              {formError ? <p role="alert" className="text-sm font-medium text-red-600">{formError}</p> : null}
            </div>
            <div className="border-t border-slate-200 p-4">
              <Button type="submit" className="w-full" disabled={isPending}>
                {isPending ? "Salvando…" : "Salvar lançamento"}
              </Button>
            </div>
          </form>
        ) : null}
      </Sheet>
    </div>
  );
}

function InventoryCard({ month, closingStockCents, notes, stockValueCents, onToast }: { month: string; closingStockCents: number | null; notes: string | null; stockValueCents: number; onToast: (t: ToastState) => void }) {
  const { run, isPending } = useRunAction();
  const [value, setValue] = useState(closingStockCents === null ? "" : centsToReais(closingStockCents));
  const [note, setNote] = useState(notes ?? "");

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const cents = reaisToCents(value);
    if (cents === null) return onToast({ kind: "error", message: "Informe o valor do estoque (pode ser 0,00)." });
    run(
      async () => {
        const result = await saveInventory({ month, closingStockValueCents: cents, notes: note.trim() || null });
        if (!result.ok) onToast({ kind: "error", message: result.error });
        return result;
      },
      () => onToast({ kind: "success", message: "Inventário salvo. A DRE usa CMV = estoque inicial + compras − estoque final." }),
    );
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
      <h2 className="font-extrabold">Inventário de fechamento ({month.split("-").reverse().join("/")})</h2>
      <p className="text-xs text-slate-500">
        Valor do estoque no último dia do mês. O estoque inicial é o fechamento do mês anterior. Sem este valor, o CMV é só o que foi comprado no mês.
      </p>
      <FormField label="Valor do estoque final" prefix="R$">
        <Input className={inputCls} inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder="0,00" />
      </FormField>
      <FormField label="Observações">
        <Input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
      </FormField>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={isPending}>
          {isPending ? "Salvando…" : "Salvar inventário"}
        </Button>
        {stockValueCents > 0 ? (
          <Button type="button" size="sm" variant="outline" className="border-slate-200 bg-white text-slate-700" onClick={() => setValue(centsToReais(stockValueCents))}>
            Usar estoque atual ({formatCents(stockValueCents)})
          </Button>
        ) : null}
      </div>
    </form>
  );
}

function DrawerCard({ drawer, expenseAccounts, onToast }: { drawer: DrawerView; expenseAccounts: AccountOption[]; onToast: (t: ToastState) => void }) {
  const { run, isPending } = useRunAction();
  const [opening, setOpening] = useState(drawer.shift ? centsToReais(drawer.shift.openingCents) : "");
  const [counted, setCounted] = useState(drawer.shift?.countedCents != null ? centsToReais(drawer.shift.countedCents) : "");
  const [wAccount, setWAccount] = useState(expenseAccounts[0]?.id ?? "");
  const [wDesc, setWDesc] = useState("");
  const [wAmount, setWAmount] = useState("");
  const closed = drawer.shift?.closed ?? false;
  const rec = drawer.reconciliation;

  const report = (result: { ok: boolean; error?: string }) => {
    if (!result.ok) onToast({ kind: "error", message: result.error ?? "Erro." });
  };

  function open(event: React.FormEvent) {
    event.preventDefault();
    const cents = reaisToCents(opening);
    if (cents === null) return onToast({ kind: "error", message: "Informe o troco inicial (pode ser 0,00)." });
    run(async () => {
      const r = await openShift({ date: drawer.date, openingCents: cents });
      report(r);
      return r;
    }, () => onToast({ kind: "success", message: "Caixa aberto." }));
  }

  function withdraw(event: React.FormEvent) {
    event.preventDefault();
    const cents = reaisToCents(wAmount);
    if (!cents) return onToast({ kind: "error", message: "Informe o valor da sangria/compra." });
    run(async () => {
      const r = await addWithdrawal({ accountId: wAccount, description: wDesc, amountCents: cents, date: drawer.date });
      report(r);
      return r;
    }, () => {
      setWDesc("");
      setWAmount("");
      onToast({ kind: "success", message: "Saída do caixa registrada como despesa." });
    });
  }

  function close(event: React.FormEvent) {
    event.preventDefault();
    const cents = reaisToCents(counted);
    if (cents === null) return onToast({ kind: "error", message: "Informe o valor contado na gaveta." });
    if (!window.confirm("Fechar o caixa do dia? Depois de fechado não dá para reabrir.")) return;
    run(async () => {
      const r = await closeShift({ date: drawer.date, countedCents: cents, notes: null });
      report(r);
      return r;
    }, () => onToast({ kind: "success", message: "Caixa conferido e fechado." }));
  }

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
      <h2 className="flex items-center gap-2 font-extrabold">
        <Wallet className="h-5 w-5 text-brand" /> Caixa do dia ({drawer.date.split("-").reverse().join("/")})
      </h2>

      {!drawer.shift ? (
        <form onSubmit={open} className="flex items-end gap-2">
          <FormField label="Troco inicial na gaveta" prefix="R$" className="flex-1">
            <Input className={inputCls} inputMode="decimal" value={opening} onChange={(e) => setOpening(e.target.value)} placeholder="0,00" />
          </FormField>
          <Button type="submit" size="sm" disabled={isPending} className="mb-0.5">
            Abrir caixa
          </Button>
        </form>
      ) : (
        <dl className="grid grid-cols-2 gap-2 text-sm">
          <dt className="text-slate-500">Abertura</dt>
          <dd className="text-right font-semibold tabular-nums">{formatCents(drawer.shift.openingCents)}</dd>
          <dt className="text-slate-500">Vendas em dinheiro</dt>
          <dd className="text-right font-semibold tabular-nums">+ {formatCents(drawer.cashSalesCents)}</dd>
          {drawer.suppliesCents > 0 ? (
            <>
              <dt className="text-slate-500">Suprimentos</dt>
              <dd className="text-right font-semibold tabular-nums">+ {formatCents(drawer.suppliesCents)}</dd>
            </>
          ) : null}
          <dt className="text-slate-500">Sangrias e compras</dt>
          <dd className="text-right font-semibold tabular-nums">− {formatCents(drawer.withdrawalsCents)}</dd>
          <dt className="border-t border-slate-200 pt-2 font-semibold">Esperado na gaveta</dt>
          <dd className="border-t border-slate-200 pt-2 text-right font-extrabold tabular-nums">{formatCents(rec?.expectedCents ?? 0)}</dd>
          {rec && rec.differenceCents !== null ? (
            <>
              <dt className="text-slate-500">Contado</dt>
              <dd className="text-right font-semibold tabular-nums">{formatCents(drawer.shift.countedCents ?? 0)}</dd>
              <dt className="font-semibold">Diferença</dt>
              <dd className={cn("text-right font-extrabold tabular-nums", rec.status === "BALANCED" ? "text-emerald-700" : "text-rose-700")}>
                {rec.status === "BALANCED" ? "Bateu certinho" : `${rec.differenceCents > 0 ? "Sobra" : "Falta"} ${formatCents(Math.abs(rec.differenceCents))}`}
              </dd>
            </>
          ) : null}
        </dl>
      )}

      {drawer.shift && !closed ? (
        <>
          <form onSubmit={withdraw} className="space-y-2 border-t border-slate-100 pt-3">
            <p className="text-xs font-semibold text-slate-500">Sangria / compra rápida de balcão</p>
            <select className={selectCls} value={wAccount} onChange={(e) => setWAccount(e.target.value)} aria-label="Conta da despesa">
              {expenseAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} {a.name}
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <Input className={cn(inputCls, "flex-1")} placeholder="O que foi pago" value={wDesc} onChange={(e) => setWDesc(e.target.value)} required maxLength={200} />
              <Input className={cn(inputCls, "w-28")} inputMode="decimal" placeholder="R$ 0,00" value={wAmount} onChange={(e) => setWAmount(e.target.value)} required />
            </div>
            <Button type="submit" size="sm" variant="outline" disabled={isPending}>
              Registrar saída
            </Button>
          </form>
          <form onSubmit={close} className="flex items-end gap-2 border-t border-slate-100 pt-3">
            <FormField label="Contagem final da gaveta" prefix="R$" className="flex-1">
              <Input className={inputCls} inputMode="decimal" value={counted} onChange={(e) => setCounted(e.target.value)} placeholder="0,00" />
            </FormField>
            <Button type="submit" size="sm" disabled={isPending} className="mb-0.5">
              Conferir e fechar
            </Button>
          </form>
        </>
      ) : null}

      {drawer.withdrawals.length > 0 ? (
        <ul className="divide-y divide-slate-100 border-t border-slate-100 text-sm">
          {drawer.withdrawals.map((w) => (
            <li key={w.id} className="flex justify-between gap-3 py-1.5">
              <span className="min-w-0 truncate">
                {w.description} <span className="text-xs text-slate-400">{w.accountCode}</span>
              </span>
              <span className="shrink-0 tabular-nums">− {formatCents(w.amountCents)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
