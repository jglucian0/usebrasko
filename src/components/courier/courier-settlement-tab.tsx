"use client";

import { CheckCircle2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { getMySettlement } from "@/actions/courier";
import { paymentShortLabel, periodFooter, summarizeLines, type SettlementEntry } from "@/core/courier/settlement";
import type { CourierSettlementView } from "@/infra/db/courier-settlement";
import { cn, formatCents } from "@/lib/utils";

type Period = "today" | "pending" | "week";

const PERIODS: { id: Period; label: string }[] = [
  { id: "today", label: "Hoje" },
  { id: "pending", label: "Pendente" },
  { id: "week", label: "7 dias" },
];

const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const dateLabel = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });

/** Entregas do período escolhido, da mais recente para a mais antiga. */
function linesFor(data: CourierSettlementView, period: Period): SettlementEntry[] {
  const lines = period === "today" ? data.todayLines : period === "pending" ? data.pendingLines : data.history.flatMap((d) => d.lines);
  return [...lines].sort((a, b) => b.at.localeCompare(a.at));
}

/** Aba "Financeiro": um único extrato com filtro de período (Hoje / Pendente / 7 dias) e a lista das entregas. */
export function CourierSettlementTab() {
  const [data, setData] = useState<CourierSettlementView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<Period | null>(null);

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

  const period: Period = chosen ?? (data && data.pendingBeforeToday > 0 ? "pending" : "today");
  const lines = useMemo(() => (data ? linesFor(data, period) : []), [data, period]);
  const totals = useMemo(() => summarizeLines(lines), [lines]);
  const footer = useMemo(() => periodFooter(lines), [lines]);

  if (error) return <p className="rounded-xl border border-red-400/50 bg-red-500/10 p-3 text-sm font-semibold text-red-200">{error}</p>;
  if (!data) return <p className="p-8 text-center text-sm text-white/60">Carregando…</p>;

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Período" className="grid grid-cols-3 gap-1 rounded-xl bg-white/10 p-1">
        {PERIODS.map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={period === p.id}
            onClick={() => setChosen(p.id)}
            className={cn("h-9 rounded-lg text-sm font-bold transition", period === p.id ? "bg-white text-[#0A2540]" : "text-white/70")}
          >
            {p.label}
          </button>
        ))}
      </div>

      <section className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04]">
        <div className="flex items-start justify-between gap-3 p-4">
          <div>
            <p className="text-xs font-bold uppercase text-white/60">Você ganhou</p>
            <p className="text-4xl font-black text-emerald-300">{formatCents(totals.feesCents)}</p>
          </div>
          <span className="shrink-0 rounded-full bg-white/10 px-2.5 py-1 text-xs font-bold text-white/80">
            {totals.deliveries} {totals.deliveries === 1 ? "entrega" : "entregas"}
          </span>
        </div>

        <dl className="divide-y divide-white/10 border-t border-white/10 px-4 text-sm">
          <div className="flex items-center justify-between py-3">
            <dt className="text-white/70">Taxas de entrega</dt>
            <dd className="font-bold">{formatCents(totals.feesCents)}</dd>
          </div>
          <div className="flex items-center justify-between py-3">
            <dt className="text-white/70">Dinheiro recebido na rua</dt>
            <dd className="font-bold">{formatCents(totals.cashCents)}</dd>
          </div>
        </dl>
        {totals.cardMachineCents > 0 ? <p className="px-4 pb-3 text-xs text-white/50">Maquininha: {formatCents(totals.cardMachineCents)} (não entra no acerto do caixa)</p> : null}

        <div
          className={cn(
            "px-4 py-3 text-base font-extrabold",
            footer.kind === "RETURN" && "bg-amber-400/15 text-amber-200",
            footer.kind === "RECEIVE" && "bg-emerald-500/15 text-emerald-200",
            footer.kind === "SETTLED" && "bg-white/5 text-white/70",
          )}
        >
          {footer.kind === "RETURN" ? `Devolver ao caixa: ${formatCents(footer.cents)}` : footer.kind === "RECEIVE" ? `Receber da loja: ${formatCents(footer.cents)}` : "✓ Tudo acertado"}
        </div>
      </section>

      {period === "pending" && data.pendingBeforeToday > 0 ? (
        <p className="text-xs text-white/60">
          Inclui {data.pendingBeforeToday} {data.pendingBeforeToday === 1 ? "entrega" : "entregas"} de dias anteriores.
        </p>
      ) : null}

      {lines.length === 0 ? (
        <p className="p-6 text-center text-sm text-white/60">{period === "pending" ? "Nada pendente com a loja." : "Nenhuma entrega neste período."}</p>
      ) : (
        <ul className="divide-y divide-white/10 rounded-2xl border border-white/10 bg-white/[0.04] px-4 text-sm">
          {lines.map((l) => (
            <li key={l.orderNumber} className="flex items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="font-bold">
                  #{l.orderNumber}
                  {l.settled ? <CheckCircle2 aria-label="Acertado" className="ml-1.5 inline h-3.5 w-3.5 text-emerald-300" /> : null}
                </p>
                <p className="text-xs text-white/60">
                  {period === "week" ? `${dateLabel(l.at)} ${timeLabel(l.at)}` : timeLabel(l.at)} • {paymentShortLabel(l.paymentMethod)}
                </p>
              </div>
              <span className="shrink-0 font-black text-emerald-300">{formatCents(l.feeCents)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
