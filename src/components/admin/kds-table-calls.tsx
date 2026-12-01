"use client";

import { BellRing, Receipt } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { clearRequests } from "@/actions/tables-admin";
import type { TableCall } from "@/infra/tables/tables";

/** Aviso no painel de Pedidos: mesa que chamou o garçom ou pediu a conta pelo QR. "Atendi" limpa o chamado. */
export function TableCallsBanner({ calls, onChanged }: { calls: TableCall[]; onChanged: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  if (calls.length === 0) return null;

  async function attend(tableId: string) {
    setBusy(tableId);
    try {
      await clearRequests({ tableId });
      onChanged();
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-label="Chamados das mesas" role="alert" className="mb-3 space-y-2 rounded-2xl border border-red-200 bg-red-50 p-3">
      {calls.map((c) => (
        <div key={c.tableId} className="flex flex-wrap items-center gap-2 text-sm text-red-900">
          {c.bill ? <Receipt className="h-4 w-4 shrink-0" /> : <BellRing className="h-4 w-4 shrink-0" />}
          <span className="min-w-0 flex-1 font-semibold">
            Mesa {c.label}: {c.bill && c.call ? "chamou o garçom e quer a conta" : c.bill ? "quer a conta" : "chamou o garçom"}
          </span>
          <Link href="/admin/mesas" className="text-xs font-semibold underline">
            Ver mesas
          </Link>
          <button
            type="button"
            onClick={() => void attend(c.tableId)}
            disabled={busy === c.tableId}
            className="h-8 rounded-lg bg-brand px-3 text-xs font-bold text-brand-fg disabled:opacity-60"
          >
            Atendi
          </button>
        </div>
      ))}
    </section>
  );
}
