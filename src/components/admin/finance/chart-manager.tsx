"use client";

import { Lock, Plus, Trash2 } from "lucide-react";
import { useState } from "react";

import { createAccount, deleteAccount, saveFinanceSettings, updateAccount } from "@/actions/finance-admin";
import { FormField } from "@/components/admin/form-field";
import { centsToReais, reaisToCents } from "@/components/admin/money";
import { Toast, type ToastState } from "@/components/admin/toast";
import { useRunAction } from "@/components/admin/use-run-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { DRE_GROUP_LABELS, DRE_GROUPS, type AccountNature, type DreGroup } from "@/core/finance/chart-of-accounts";
import type { FinanceSettings, OrderPaymentMethod } from "@/core/finance/ledger-rules";
import { cn } from "@/lib/utils";

const selectCls = "h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500";
const inputCls = "border-slate-300 bg-white text-slate-900";

export type ChartAccount = { id: string; code: string; name: string; dreGroup: DreGroup; nature: AccountNature; isSystem: boolean; active: boolean };

const FEE_LABELS: Record<OrderPaymentMethod, string> = {
  PIX: "PIX (Asaas)",
  CREDIT_CARD: "Cartão de crédito online (Asaas)",
  CARD_ON_DELIVERY: "Cartão na entrega (maquininha)",
  CASH: "Dinheiro",
};

const bpsToPercent = (bps: number) => (bps / 100).toFixed(2).replace(".", ",");
const percentToBps = (value: string): number | null => {
  const n = Number(value.trim().replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
};

function AccountRow({ account, onToast }: { account: ChartAccount; onToast: (t: ToastState) => void }) {
  const { run, isPending } = useRunAction();
  const [name, setName] = useState(account.name);

  const save = (nextName: string, active: boolean) =>
    run(
      async () => {
        const r = await updateAccount({ id: account.id, name: nextName, active });
        if (!r.ok) onToast({ kind: "error", message: r.error });
        return r;
      },
      () => onToast({ kind: "success", message: "Conta atualizada." }),
    );

  function remove() {
    if (!window.confirm(`Excluir a conta ${account.code} ${account.name}?`)) return;
    run(
      async () => {
        const r = await deleteAccount({ id: account.id });
        if (!r.ok) onToast({ kind: "error", message: r.error });
        return r;
      },
      () => onToast({ kind: "success", message: "Conta excluída." }),
    );
  }

  return (
    <li className={cn("flex flex-wrap items-center gap-3 px-4 py-2.5", !account.active && "opacity-60")}>
      <span className="w-12 shrink-0 text-sm font-semibold tabular-nums text-slate-500">{account.code}</span>
      <Input
        className={cn(inputCls, "h-9 min-w-48 flex-1")}
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => name.trim() && name.trim() !== account.name && save(name.trim(), account.active)}
        aria-label={`Nome da conta ${account.code}`}
        maxLength={80}
      />
      <span className="w-16 shrink-0 text-xs font-semibold text-slate-500">{account.nature === "CREDIT" ? "Crédito" : "Débito"}</span>
      {account.isSystem ? (
        <span title="Conta do sistema: usada pelos lançamentos automáticos" className="flex w-24 shrink-0 items-center gap-1 text-xs text-slate-400">
          <Lock className="h-3.5 w-3.5" /> Sistema
        </span>
      ) : (
        <span className="flex w-24 shrink-0 items-center gap-2">
          <Switch aria-label={`Conta ${account.code} ativa`} checked={account.active} disabled={isPending} onCheckedChange={(v) => save(name.trim() || account.name, v)} />
          <button type="button" aria-label="Excluir conta" className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50" onClick={remove}>
            <Trash2 className="h-4 w-4" />
          </button>
        </span>
      )}
    </li>
  );
}

function NewAccountForm({ onToast }: { onToast: (t: ToastState) => void }) {
  const { run, isPending } = useRunAction();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [group, setGroup] = useState<DreGroup>("FIXED_EXPENSES");
  const [nature, setNature] = useState<AccountNature>("DEBIT");

  function submit(event: React.FormEvent) {
    event.preventDefault();
    run(
      async () => {
        const r = await createAccount({ code, name, dreGroup: group, nature });
        if (!r.ok) onToast({ kind: "error", message: r.error });
        return r;
      },
      () => {
        setCode("");
        setName("");
        onToast({ kind: "success", message: "Conta criada." });
      },
    );
  }

  return (
    <form onSubmit={submit} className="grid grid-cols-1 items-start gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:grid-cols-[6rem_1fr_14rem_8rem_auto]">
      <FormField label="Código" hint="Ex.: 5.07">
        <Input className={inputCls} value={code} onChange={(e) => setCode(e.target.value)} placeholder="5.07" required />
      </FormField>
      <FormField label="Nome da conta">
        <Input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />
      </FormField>
      <FormField label="Grupo da DRE">
        <select className={selectCls} value={group} onChange={(e) => setGroup(e.target.value as DreGroup)}>
          {DRE_GROUPS.map((g) => (
            <option key={g} value={g}>
              {DRE_GROUP_LABELS[g]}
            </option>
          ))}
        </select>
      </FormField>
      <FormField label="Natureza">
        <select className={selectCls} value={nature} onChange={(e) => setNature(e.target.value as AccountNature)}>
          <option value="DEBIT">Débito (saída)</option>
          <option value="CREDIT">Crédito (entrada)</option>
        </select>
      </FormField>
      <Button type="submit" disabled={isPending} className="mt-7">
        <Plus className="h-4 w-4" /> Criar
      </Button>
    </form>
  );
}

function SettingsForm({ settings, onToast }: { settings: FinanceSettings; onToast: (t: ToastState) => void }) {
  const { run, isPending } = useRunAction();
  const [tax, setTax] = useState(bpsToPercent(settings.taxRateBps));
  const [fees, setFees] = useState(() =>
    Object.fromEntries(
      (Object.keys(FEE_LABELS) as OrderPaymentMethod[]).map((m) => [m, { percent: bpsToPercent(settings.fees[m].percentBps), fixed: centsToReais(settings.fees[m].fixedCents) }]),
    ) as Record<OrderPaymentMethod, { percent: string; fixed: string }>,
  );

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const taxRateBps = percentToBps(tax);
    const parsed = {} as FinanceSettings["fees"];
    for (const m of Object.keys(FEE_LABELS) as OrderPaymentMethod[]) {
      const percentBps = percentToBps(fees[m].percent);
      const fixedCents = reaisToCents(fees[m].fixed || "0");
      if (percentBps === null || fixedCents === null) return onToast({ kind: "error", message: `Confira a taxa de ${FEE_LABELS[m]}.` });
      parsed[m] = { percentBps, fixedCents };
    }
    if (taxRateBps === null) return onToast({ kind: "error", message: "Confira a alíquota de imposto." });
    run(
      async () => {
        const r = await saveFinanceSettings({ taxRateBps, fees: parsed });
        if (!r.ok) onToast({ kind: "error", message: r.error });
        return r;
      },
      () => onToast({ kind: "success", message: "Parâmetros salvos. Valem para os próximos pedidos lançados." }),
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
      <div>
        <h2 className="font-extrabold">Parâmetros dos lançamentos automáticos</h2>
        <p className="mt-1 text-xs text-slate-500">
          Cada pedido pago lança a taxa estimada do meio de pagamento (conta 4.01) e uma provisão de imposto (conta 2.03). Ajuste aos valores do seu contrato e do seu regime tributário. Pedidos já lançados não mudam.
        </p>
      </div>
      <FormField label="Alíquota de imposto sobre vendas" suffix="%" hint="Ex.: 4 para 4% (Simples). Zero = sem provisão." className="max-w-xs">
        <Input className={inputCls} inputMode="decimal" value={tax} onChange={(e) => setTax(e.target.value)} />
      </FormField>
      <div className="grid gap-3 md:grid-cols-2">
        {(Object.keys(FEE_LABELS) as OrderPaymentMethod[]).map((m) => (
          <div key={m} className="grid grid-cols-2 items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
            <p className="col-span-2 text-sm font-bold text-slate-800">{FEE_LABELS[m]}</p>
            <FormField label="Percentual" suffix="%">
              <Input className={inputCls} inputMode="decimal" value={fees[m].percent} onChange={(e) => setFees({ ...fees, [m]: { ...fees[m], percent: e.target.value } })} />
            </FormField>
            <FormField label="Fixo por pedido" prefix="R$">
              <Input className={inputCls} inputMode="decimal" value={fees[m].fixed} onChange={(e) => setFees({ ...fees, [m]: { ...fees[m], fixed: e.target.value } })} />
            </FormField>
          </div>
        ))}
      </div>
      <Button type="submit" disabled={isPending}>
        {isPending ? "Salvando…" : "Salvar parâmetros"}
      </Button>
    </form>
  );
}

export function ChartManager({ accounts, settings }: { accounts: ChartAccount[]; settings: FinanceSettings }) {
  const [toast, setToast] = useState<ToastState>(null);

  return (
    <div className="space-y-6">
      <Toast toast={toast} onDismiss={() => setToast(null)} />
      <NewAccountForm onToast={setToast} />

      {DRE_GROUPS.map((group) => {
        const list = accounts.filter((a) => a.dreGroup === group);
        if (list.length === 0) return null;
        return (
          <section key={group} className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
            <h2 className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-extrabold">{DRE_GROUP_LABELS[group]}</h2>
            <ul className="divide-y divide-slate-100">
              {list.map((a) => (
                <AccountRow key={a.id} account={a} onToast={setToast} />
              ))}
            </ul>
          </section>
        );
      })}

      <SettingsForm settings={settings} onToast={setToast} />
    </div>
  );
}
