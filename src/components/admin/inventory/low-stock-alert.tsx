import { AlertTriangle } from "lucide-react";
import Link from "next/link";

import { formatBaseQty } from "@/core/inventory/units";
import { loadLowStock } from "@/infra/inventory/stock";

/** Faixa de alerta de estoque mínimo (some quando está tudo acima do mínimo). Só lê o banco quando a tela abre. */
export async function LowStockAlert({ tenantId }: { tenantId: string }) {
  const low = await loadLowStock(tenantId).catch(() => []);
  if (low.length === 0) return null;
  const depleted = low.filter((i) => i.depleted).length;
  return (
    <div role="alert" className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
      <div className="min-w-0">
        <p className="font-bold">
          Estoque mínimo: {low.length} {low.length === 1 ? "insumo precisa" : "insumos precisam"} de reposição
          {depleted > 0 ? ` (${depleted} esgotado${depleted > 1 ? "s" : ""})` : ""}
        </p>
        <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5">
          {low.slice(0, 8).map((i) => (
            <li key={i.id}>
              <span className="font-semibold">{i.name}</span>: {formatBaseQty(i.currentStockBaseQty, i.baseUnit)} de {formatBaseQty(i.minStockBaseQty, i.baseUnit)}
            </li>
          ))}
          {low.length > 8 ? <li>e mais {low.length - 8}…</li> : null}
        </ul>
        <Link href="/admin/estoque" className="mt-1.5 inline-block font-semibold underline">
          Abrir estoque
        </Link>
      </div>
    </div>
  );
}
