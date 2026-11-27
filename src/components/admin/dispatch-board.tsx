"use client";

import { AlertTriangle, Banknote, Bike, CheckCircle2, CreditCard, Wallet } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { assignOrdersToCourier, settleCourier, type DispatchData } from "@/actions/dispatch-admin";
import { cn, formatCents } from "@/lib/utils";

import { SettlementHistory } from "./settlement-history";

/**
 * Despacho: marca 1 ou mais entregas prontas, escolhe o entregador e atribui (a saída em lote). Abaixo, o acerto de cada
 * entregador (taxas, dinheiro a devolver ao caixa, maquininha) com o botão "Marcar como acertado" (só o dono).
 */
export function DispatchBoard({ data, isOwner }: { data: DispatchData; isOwner: boolean }) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [courierId, setCourierId] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  function assign() {
    if (selected.size === 0 || !courierId) return;
    startTransition(async () => {
      const r = await assignOrdersToCourier({ courierId, orderIds: [...selected] }).catch(() => null);
      if (!r) return setMessage({ ok: false, text: "Sem conexão." });
      if (!r.ok) return setMessage({ ok: false, text: r.error });
      setMessage({ ok: true, text: `${r.data.count} entrega(s) atribuída(s).` });
      setSelected(new Set());
      router.refresh();
    });
  }

  function settle(id: string, name: string) {
    if (!window.confirm(`Marcar as entregas de ${name} como acertadas? Isto zera o pendente dele.`)) return;
    startTransition(async () => {
      const r = await settleCourier({ courierId: id }).catch(() => null);
      if (!r) return setMessage({ ok: false, text: "Sem conexão." });
      if (!r.ok) return setMessage({ ok: false, text: r.error });
      setMessage({ ok: true, text: `${name}: ${r.data.count} entrega(s) acertada(s).` });
      router.refresh();
    });
  }

  return (
    <div className="space-y-8">
      {message ? (
        <p role="status" className={cn("rounded-xl border p-3 text-sm font-semibold", message.ok ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600" : "border-red-500/40 bg-red-500/10 text-red-600")}>
          {message.text}
        </p>
      ) : null}

      {data.couriers.length === 0 ? (
        <p className="rounded-xl border border-dashed border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          Nenhum entregador cadastrado.{" "}
          <Link href="/admin/config?aba=equipe" className="font-bold underline">
            Cadastre em Configurações → Equipe
          </Link>{" "}
          para atribuir as entregas.
        </p>
      ) : null}

      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
          <Bike className="h-5 w-5" /> Entregas prontas ({data.orders.length})
        </h2>
        {data.orders.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">Nenhuma entrega aguardando saída.</p>
        ) : (
          <ul className="space-y-2">
            {data.orders.map((o) => (
              <li key={o.id}>
                <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-slate-900">
                  <input type="checkbox" checked={selected.has(o.id)} onChange={() => toggle(o.id)} className="h-5 w-5" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold">
                      #{o.orderNumber} • {o.customerName}
                    </span>
                    <span className="block truncate text-xs text-slate-500">
                      {o.neighborhood ?? "sem bairro"} • {o.paymentLabel}
                    </span>
                    {o.issue ? (
                      <span className="mt-1 inline-flex items-center gap-1 rounded-md bg-red-500/10 px-1.5 py-0.5 text-[11px] font-bold text-red-600">
                        <AlertTriangle className="h-3 w-3" /> Ocorrência: {o.issue}
                      </span>
                    ) : null}
                  </span>
                  <span className={cn("shrink-0 rounded-md px-2 py-1 text-[11px] font-bold", o.courierName ? "bg-emerald-500/15 text-emerald-600" : "bg-amber-500/15 text-amber-600")}>
                    {o.courierName ? `Com ${o.courierName}` : "Sem entregador"}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}

        {data.orders.length > 0 ? (
          <div className="flex flex-col gap-2 sm:flex-row">
            <select value={courierId} onChange={(e) => setCourierId(e.target.value)} className="h-11 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900" aria-label="Entregador">
              <option value="">Escolha o entregador…</option>
              {data.couriers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.isOnline ? "(online)" : "(offline)"}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={pending || selected.size === 0 || !courierId}
              onClick={assign}
              className="h-11 rounded-xl bg-amber-500 px-5 text-sm font-bold text-slate-900 disabled:opacity-50"
            >
              Atribuir {selected.size > 0 ? `(${selected.size})` : ""}
            </button>
          </div>
        ) : null}
      </section>

      {isOwner ? (
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
            <Wallet className="h-5 w-5" /> Acerto de motoboys
          </h2>
          {data.settlements.length === 0 ? <p className="text-sm text-slate-500">Nenhum entregador ativo.</p> : null}
          <div className="grid gap-3 md:grid-cols-2">
            {data.settlements.map((s) => (
              <article key={s.courierId} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 shadow-sm">
                <header className="flex items-center justify-between gap-2">
                  <p className="font-bold">{s.name}</p>
                  <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", s.isOnline ? "bg-emerald-500/15 text-emerald-600" : "bg-slate-500/15 text-slate-500")}>{s.isOnline ? "online" : "offline"}</span>
                </header>
                <p className="text-xs text-slate-500">Hoje: {s.today.deliveries} {s.today.deliveries === 1 ? "entrega" : "entregas"} • taxas {formatCents(s.today.feesCents)}</p>
                <dl className="space-y-1.5 text-sm">
                  <div className="flex justify-between"><dt>Pendente de acerto</dt><dd className="font-bold">{s.pendingOrders} {s.pendingOrders === 1 ? "entrega" : "entregas"}</dd></div>
                  <div className="flex justify-between"><dt className="flex items-center gap-1.5"><Wallet className="h-4 w-4" /> Taxas (repasse)</dt><dd className="font-bold">{formatCents(s.pending.feesCents)}</dd></div>
                  <div className="flex justify-between"><dt className="flex items-center gap-1.5"><Banknote className="h-4 w-4" /> Dinheiro a devolver</dt><dd className="font-bold">{formatCents(s.pending.cashCents)}</dd></div>
                  <div className="flex justify-between"><dt className="flex items-center gap-1.5"><CreditCard className="h-4 w-4" /> Maquininha</dt><dd className="font-bold">{formatCents(s.pending.cardMachineCents)}</dd></div>
                </dl>
                <p className="rounded-lg bg-slate-500/10 p-2 text-sm font-bold">
                  {s.pending.netToCourierCents >= 0 ? `Loja paga ao entregador: ${formatCents(s.pending.netToCourierCents)}` : `Entregador devolve ao caixa: ${formatCents(-s.pending.netToCourierCents)}`}
                </p>
                <button
                  type="button"
                  disabled={pending || s.pendingOrders === 0}
                  onClick={() => settle(s.courierId, s.name)}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 text-sm font-bold text-white disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" /> Marcar como acertado
                </button>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {isOwner ? <SettlementHistory /> : null}
    </div>
  );
}
