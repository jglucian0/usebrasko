"use client";

import { ChevronDown, History, Loader2 } from "lucide-react";
import { useState, useTransition } from "react";

import { getSettlementHistory } from "@/actions/dispatch-admin";
import type { SettlementBatch } from "@/core/courier/settlement-history";
import { cn, formatCents } from "@/lib/utils";

const dateTime = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

/** Seção expansível com os fechamentos já quitados. A consulta só roda na primeira abertura (poupa o Neon). */
export function SettlementHistory() {
  const [open, setOpen] = useState(false);
  const [batches, setBatches] = useState<SettlementBatch[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function load() {
    setError(null);
    startTransition(async () => {
      const r = await getSettlementHistory().catch(() => null);
      if (!r) return setError("Sem conexão. Tente de novo.");
      if (!r.ok) return setError(r.error);
      setBatches(r.data);
    });
  }

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next && batches === null && !pending) load();
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 p-4 text-left"
      >
        <span className="flex items-center gap-2 text-base font-extrabold text-slate-900">
          <History className="h-5 w-5" /> Histórico de acertos realizados
        </span>
        <ChevronDown className={cn("h-5 w-5 text-slate-400 transition", open && "rotate-180")} />
      </button>

      {open ? (
        <div className="border-t border-slate-100 p-4">
          {pending ? (
            <p className="flex items-center gap-2 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" /> Carregando…
            </p>
          ) : error ? (
            <p className="text-sm text-red-600">
              {error}{" "}
              <button type="button" onClick={load} className="font-semibold underline">
                Tentar de novo
              </button>
            </p>
          ) : batches && batches.length === 0 ? (
            <p className="text-sm text-slate-500">Nenhum acerto realizado nos últimos 60 dias.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2 pr-3 font-semibold">Acertado em</th>
                    <th className="py-2 pr-3 font-semibold">Entregador</th>
                    <th className="py-2 pr-3 text-right font-semibold">Entregas</th>
                    <th className="py-2 pr-3 text-right font-semibold">Taxas (repasse)</th>
                    <th className="py-2 pr-3 text-right font-semibold">Valor dos pedidos</th>
                    <th className="py-2 font-semibold">Pedidos</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(batches ?? []).map((b) => (
                    <tr key={b.key}>
                      <td className="whitespace-nowrap py-2.5 pr-3">{dateTime.format(new Date(b.settledAt))}</td>
                      <td className="py-2.5 pr-3 font-semibold">{b.courierName}</td>
                      <td className="py-2.5 pr-3 text-right">{b.orders}</td>
                      <td className="py-2.5 pr-3 text-right font-semibold">{formatCents(b.feeCents)}</td>
                      <td className="py-2.5 pr-3 text-right">{formatCents(b.totalCents)}</td>
                      <td className="max-w-56 truncate py-2.5 text-xs text-slate-500" title={b.orderNumbers.map((n) => `#${n}`).join(", ")}>
                        {b.orderNumbers.map((n) => `#${n}`).join(", ")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
