"use client";

import { CheckCircle2, Trophy } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { settleWaiterAction, type WaiterPerformanceData } from "@/actions/waiter-performance-admin";
import { Button } from "@/components/ui/button";
import { formatDuration } from "@/core/tables/table-status";
import { WAITER_METRIC_LABELS, type WaiterMetric } from "@/core/tables/waiter-performance";
import type { WaiterPerformanceRow } from "@/infra/tables/waiter-performance";
import { cn, formatCents } from "@/lib/utils";

import { Toast, type ToastState } from "./toast";
import { useRunAction } from "./use-run-action";

const PERIODS = [
  { days: 1, label: "Hoje" },
  { days: 7, label: "7 dias" },
  { days: 30, label: "30 dias" },
] as const;

function metricValue(row: WaiterPerformanceRow, metric: WaiterMetric): string {
  switch (metric) {
    case "revenue":
      return formatCents(row.revenueCents);
    case "orders":
      return String(row.orders);
    case "avgTicket":
      return row.tables ? formatCents(row.avgTicketCents) : "—";
    case "tables":
      return String(row.tables);
    case "avgTime":
      return row.tables ? formatDuration(row.avgTableMinutes) : "—";
    case "perGuest":
      return row.tables ? formatCents(row.perGuestCents) : "—";
    case "serviceFee":
      return formatCents(row.serviceFeeCents);
    case "commission":
      return formatCents(row.commissionCents);
  }
}

function WaiterCard({ row, rank, data, metrics, onToast }: { row: WaiterPerformanceRow; rank: number; data: WaiterPerformanceData; metrics: WaiterMetric[]; onToast: (t: ToastState) => void }) {
  const { run, isPending } = useRunAction();
  const pending = row.pendingCommissionCents + row.pendingServiceFeeCents;
  const [confirming, setConfirming] = useState(false);

  function settle() {
    run(
      () => settleWaiterAction({ waiterId: row.waiterId, fromIso: data.fromIso, toIso: data.toIso }),
      (done) => {
        setConfirming(false);
        onToast({ kind: "success", message: `Acerto de ${row.name} registrado (${done.orders} pedidos, ${done.sessions} mesas).` });
      },
    );
  }

  return (
    <li className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-extrabold", rank === 1 && row.revenueCents > 0 ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-600")}>
            {rank === 1 && row.revenueCents > 0 ? <Trophy className="h-4 w-4" /> : rank}
          </span>
          <div className="min-w-0">
            <p className="truncate font-bold text-slate-900">{row.name}</p>
            {!row.isActive ? <p className="text-xs text-slate-500">Acesso desativado</p> : null}
          </div>
        </div>
      </div>

      {metrics.length > 0 ? (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
          {metrics.map((m) => (
            <div key={m}>
              <dt className="text-xs text-slate-500">{WAITER_METRIC_LABELS[m]}</dt>
              <dd className="text-sm font-bold text-slate-900">{metricValue(row, m)}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-xs text-slate-500">Nenhuma métrica escolhida em Configurações → Salão &amp; Mesas.</p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3">
        <div className="text-xs text-slate-600">
          <p>
            A acertar: <b className="text-slate-900">{formatCents(pending)}</b>
          </p>
          <p>
            Comissão {formatCents(row.pendingCommissionCents)} (entra na DRE como custo) + taxa de serviço {formatCents(row.pendingServiceFeeCents)} (só repasse, não é custo)
          </p>
        </div>
        {confirming ? (
          <div className="flex gap-2">
            <Button size="sm" disabled={isPending} onClick={settle}>
              <CheckCircle2 className="h-4 w-4" /> Confirmar acerto
            </Button>
            <Button size="sm" variant="outline" onClick={() => setConfirming(false)}>
              Cancelar
            </Button>
          </div>
        ) : (
          <Button size="sm" variant="outline" disabled={pending === 0} onClick={() => setConfirming(true)}>
            Marcar como acertado
          </Button>
        )}
      </div>
    </li>
  );
}

/** Ranking e acerto dos garçons. O acerto vale para o período mostrado, só para contas já fechadas. */
export function WaiterPerformanceBoard({ data }: { data: WaiterPerformanceData }) {
  const [toast, setToast] = useState<ToastState>(null);
  const totalRevenue = data.rows.reduce((sum, r) => sum + r.revenueCents, 0);

  return (
    <div className="space-y-4">
      <Toast toast={toast} onDismiss={() => setToast(null)} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          {PERIODS.map((p) => (
            <Link
              key={p.days}
              href={`/admin/garcons?dias=${p.days}`}
              className={cn("rounded-xl px-4 py-2 text-sm font-semibold", data.days === p.days ? "bg-amber-500 text-slate-900" : "bg-white text-slate-600 ring-1 ring-slate-200")}
            >
              {p.label}
            </Link>
          ))}
        </div>
        <p className="text-xs text-slate-500">
          Comissão: <b>{data.commissionPct}%</b> sobre as vendas do garçom (mude em Configurações → Salão &amp; Mesas)
        </p>
      </div>

      <p className="text-sm text-slate-600">
        Vendas de salão com garçom no período: <b className="text-slate-900">{formatCents(totalRevenue)}</b>
        {data.unassignedRevenueCents > 0 ? <> • sem garçom (QR e painel): {formatCents(data.unassignedRevenueCents)}</> : null}
      </p>

      {data.rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 py-12 text-center text-sm text-slate-500">
          <p>Nenhum garçom cadastrado ou com movimento no período.</p>
          <Link href="/admin/config?aba=equipe" className="mt-2 inline-block font-bold text-amber-700 underline">
            Cadastrar garçons em Configurações → Equipe
          </Link>
        </div>
      ) : (
        <ul className="space-y-3">
          {data.rows.map((row, i) => (
            <WaiterCard key={row.waiterId} row={row} rank={i + 1} data={data} metrics={data.metrics} onToast={setToast} />
          ))}
        </ul>
      )}
    </div>
  );
}
