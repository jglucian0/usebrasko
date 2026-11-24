"use client";

import { Banknote, CheckCircle2, CreditCard, Wallet } from "lucide-react";
import { useEffect, useState } from "react";

import { getMySettlement } from "@/actions/courier";
import type { Settlement } from "@/core/courier/settlement";
import type { CourierSettlementView } from "@/infra/db/courier-settlement";
import { formatCents } from "@/lib/utils";

function Totals({ s }: { s: Settlement }) {
  const rows = [
    { icon: Wallet, label: "Taxas de entrega (seu repasse)", value: s.feesCents, tone: "text-emerald-300" },
    { icon: Banknote, label: "Dinheiro recebido (devolver ao caixa)", value: s.cashCents, tone: "text-amber-300" },
    { icon: CreditCard, label: "Recebido na maquininha", value: s.cardMachineCents, tone: "text-sky-300" },
  ];
  return (
    <ul className="space-y-2">
      {rows.map(({ icon: Icon, label, value, tone }) => (
        <li key={label} className="flex items-center justify-between gap-3 rounded-xl bg-white/5 px-3 py-2.5">
          <span className="flex items-center gap-2 text-sm text-white/80">
            <Icon className="h-4 w-4 shrink-0" /> {label}
          </span>
          <span className={`text-base font-black ${tone}`}>{formatCents(value)}</span>
        </li>
      ))}
    </ul>
  );
}

const dayLabel = (day: string) => new Date(`${day}T12:00:00-03:00`).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" });

/** Aba "Acerto": o resumo do turno de hoje, o que ainda falta acertar com a loja e o histórico dos últimos dias. */
export function CourierSettlementTab() {
  const [data, setData] = useState<CourierSettlementView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    getMySettlement()
      .then((r) => {
        if (!alive) return;
        if (r.ok) setData(r.data);
        else setError(r.error);
      })
      .catch(() => alive && setError("Sem conexão. Tente de novo."));
    return () => {
      alive = false;
    };
  }, []);

  if (error) return <p className="rounded-xl border border-red-400/50 bg-red-500/10 p-3 text-sm font-semibold text-red-200">{error}</p>;
  if (!data) return <p className="p-8 text-center text-sm text-white/60">Carregando…</p>;

  return (
    <div className="space-y-4">
      <section className="space-y-2 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
        <p className="text-sm font-extrabold uppercase text-white/70">Hoje</p>
        <p className="text-3xl font-black">
          {data.today.deliveries} {data.today.deliveries === 1 ? "entrega" : "entregas"}
        </p>
        <Totals s={data.today} />
      </section>

      <section className="space-y-2 rounded-2xl border-2 border-amber-400/60 bg-amber-400/10 p-4">
        <p className="text-sm font-extrabold uppercase text-amber-200">Ainda não acertado com a loja</p>
        <p className="text-sm text-white/80">{data.pending.deliveries} entregas pendentes</p>
        <Totals s={data.pending} />
        <p className="text-sm font-bold text-white">
          {data.pending.netToCourierCents >= 0
            ? `A loja deve a você ${formatCents(data.pending.netToCourierCents)}`
            : `Você deve devolver ${formatCents(-data.pending.netToCourierCents)} ao caixa`}
        </p>
      </section>

      <section className="space-y-2">
        <p className="text-sm font-extrabold uppercase text-white/70">Últimos dias</p>
        {data.history.length === 0 ? <p className="text-sm text-white/60">Nenhuma entrega nos últimos 7 dias.</p> : null}
        {data.history.map((d) => (
          <div key={d.day} className="flex items-center justify-between gap-3 rounded-xl bg-white/5 px-3 py-3 text-sm">
            <div>
              <p className="font-bold capitalize">{dayLabel(d.day)}</p>
              <p className="text-xs text-white/60">
                {d.settlement.deliveries} entregas • taxas {formatCents(d.settlement.feesCents)} • dinheiro {formatCents(d.settlement.cashCents)}
              </p>
            </div>
            {d.settled ? (
              <span className="flex shrink-0 items-center gap-1 text-xs font-bold text-emerald-300">
                <CheckCircle2 className="h-4 w-4" /> Acertado
              </span>
            ) : (
              <span className="shrink-0 text-xs font-bold text-amber-300">Pendente</span>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
