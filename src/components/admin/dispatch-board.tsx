"use client";

import { AlertTriangle, Bike } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { assignOrdersToCourier, type DispatchData } from "@/actions/dispatch-admin";
import { cn } from "@/lib/utils";

/**
 * Entregas (operação): marca 1 ou mais entregas prontas, escolhe o entregador e atribui (a saída em lote). O acerto de cada
 * entregador fica em Gestão → Entregadores (`courier-settlement-board.tsx`, só o dono).
 */
export function DispatchBoard({ data }: { data: DispatchData }) {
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
    </div>
  );
}
