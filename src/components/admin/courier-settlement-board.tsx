"use client";

import { Bike, CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { settleCourier } from "@/actions/dispatch-admin";
import { Button } from "@/components/ui/button";
import type { AdminCourierSettlement } from "@/infra/db/courier-settlement";
import { cn, formatCents } from "@/lib/utils";

import { SettlementHistory } from "./settlement-history";
import { Toast, type ToastState } from "./toast";

function CourierCard({ row, onToast }: { row: AdminCourierSettlement; onToast: (t: ToastState) => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const net = row.pending.netToCourierCents;

  function settle() {
    startTransition(async () => {
      const r = await settleCourier({ courierId: row.courierId }).catch(() => null);
      setConfirming(false);
      if (!r) return onToast({ kind: "error", message: "Sem conexão." });
      if (!r.ok) return onToast({ kind: "error", message: r.error });
      onToast({ kind: "success", message: `Acerto de ${row.name} registrado (${r.data.count} entregas).` });
      router.refresh();
    });
  }

  const metrics: { label: string; value: string }[] = [
    { label: "Entregas a acertar", value: String(row.pendingOrders) },
    { label: "Taxas (repasse)", value: formatCents(row.pending.feesCents) },
    { label: "Dinheiro a devolver", value: formatCents(row.pending.cashCents) },
    { label: "Maquininha", value: formatCents(row.pending.cardMachineCents) },
    { label: "Entregas hoje", value: String(row.today.deliveries) },
    { label: "Taxas de hoje", value: formatCents(row.today.feesCents) },
  ];

  return (
    <li className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600">
            <Bike className="h-4 w-4" />
          </span>
          <p className="truncate font-bold text-slate-900">{row.name}</p>
        </div>
        <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", row.isOnline ? "bg-emerald-500/15 text-emerald-600" : "bg-slate-500/15 text-slate-500")}>{row.isOnline ? "online" : "offline"}</span>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
        {metrics.map((m) => (
          <div key={m.label}>
            <dt className="text-xs text-slate-500">{m.label}</dt>
            <dd className="text-sm font-bold text-slate-900">{m.value}</dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3">
        <div className="text-xs text-slate-600">
          <p>
            {net >= 0 ? "Loja paga ao entregador: " : "Entregador devolve ao caixa: "}
            <b className="text-slate-900">{formatCents(Math.abs(net))}</b>
          </p>
          <p>Taxas {formatCents(row.pending.feesCents)} (repasse) − dinheiro cobrado na rua {formatCents(row.pending.cashCents)} (volta ao caixa)</p>
        </div>
        {confirming ? (
          <div className="flex gap-2">
            <Button size="sm" disabled={pending} onClick={settle}>
              <CheckCircle2 className="h-4 w-4" /> Confirmar acerto
            </Button>
            <Button size="sm" variant="outline" onClick={() => setConfirming(false)}>
              Cancelar
            </Button>
          </div>
        ) : (
          <Button size="sm" variant="outline" disabled={row.pendingOrders === 0} onClick={() => setConfirming(true)}>
            Marcar como acertado
          </Button>
        )}
      </div>
    </li>
  );
}

/**
 * Entregadores (gestão, só o dono): acerto de cada entregador, no mesmo formato da tela de Garçons. A atribuição das
 * entregas fica em Operação → Entregas.
 */
export function CourierSettlementBoard({ settlements }: { settlements: AdminCourierSettlement[] }) {
  const [toast, setToast] = useState<ToastState>(null);
  const totalNet = settlements.reduce((sum, s) => sum + s.pending.netToCourierCents, 0);
  const totalPending = settlements.reduce((sum, s) => sum + s.pendingOrders, 0);

  return (
    <div className="space-y-4">
      <Toast toast={toast} onDismiss={() => setToast(null)} />

      <p className="text-sm text-slate-600">
        Entregas a acertar: <b className="text-slate-900">{totalPending}</b> • saldo geral {totalNet >= 0 ? "a pagar aos entregadores" : "a receber deles"}:{" "}
        <b className="text-slate-900">{formatCents(Math.abs(totalNet))}</b>
      </p>

      {settlements.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 py-12 text-center text-sm text-slate-500">
          <p>Nenhum entregador ativo.</p>
          <Link href="/admin/config?aba=equipe" className="mt-2 inline-block font-bold text-amber-700 underline">
            Cadastrar entregadores em Configurações → Equipe
          </Link>
        </div>
      ) : (
        <ul className="space-y-3">
          {settlements.map((row) => (
            <CourierCard key={row.courierId} row={row} onToast={setToast} />
          ))}
        </ul>
      )}

      <SettlementHistory />
    </div>
  );
}
