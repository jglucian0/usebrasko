import { FileUp } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { ModuleGuide } from "@/components/admin/module-guide";
import { AdminShell } from "@/components/admin/admin-shell";
import { IngredientsManager } from "@/components/admin/inventory/ingredients-manager";
import { LowStockAlert } from "@/components/admin/inventory/low-stock-alert";
import { RecipesEditor } from "@/components/admin/inventory/recipes-editor";
import { ReceiptUploadButton } from "@/components/admin/inventory/receipt-upload";
import { InfoTip } from "@/components/admin/info-tip";
import { PageHeader } from "@/components/admin/page-header";
import { buttonVariants } from "@/components/ui/button";
import { formatBaseQty } from "@/core/inventory/units";
import { requireOwner } from "@/infra/auth/admin-guard";
import { loadAccounts } from "@/infra/finance/ledger";
import { loadRecipeEditorData } from "@/infra/inventory/recipes";
import { loadIngredients, loadRecentMovements } from "@/infra/inventory/stock";
import { cn, formatCents } from "@/lib/utils";

export const metadata: Metadata = { title: "Estoque | Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const TABS = [
  { id: "insumos", label: "Insumos" },
  { id: "fichas", label: "Fichas técnicas" },
  { id: "movimentos", label: "Movimentações" },
] as const;
type Tab = (typeof TABS)[number]["id"];

const MOVEMENT_LABELS: Record<string, string> = {
  PURCHASE_IN: "Compra",
  ORDER_OUT: "Venda",
  ORDER_CANCEL_IN: "Cancelamento",
  WASTE_LOSS: "Perda",
  ADJUSTMENT: "Ajuste / contagem",
};

export default async function InventoryPage({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const session = await requireOwner();
  const raw = (await searchParams).aba;
  const tab: Tab = TABS.some((t) => t.id === raw) ? (raw as Tab) : "insumos";

  const [ingredients, accounts] = await Promise.all([loadIngredients(session.tenantId), loadAccounts(session.tenantId)]);
  const cmvAccounts = accounts.filter((a) => a.dreGroup === "CMV" && a.active).map((a) => ({ id: a.id, code: a.code, name: a.name }));

  return (
    <AdminShell userName={session.name} role={session.role}>
      <div className="space-y-6">
        <ModuleGuide module="erpFinance" tenantId={session.tenantId} />
        <PageHeader
          title="Estoque"
          description="Insumos, fichas técnicas e Kardex. Cada pedido pago baixa o estoque pela ficha técnica; cada nota importada dá entrada e recalcula o custo médio."
          tabs={
            <nav aria-label="Seções do estoque" className="flex w-fit max-w-full overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 [scrollbar-width:none]">
              {TABS.map((t) => (
                <Link key={t.id} href={`/admin/estoque?aba=${t.id}`} aria-current={t.id === tab ? "page" : undefined} className={cn("shrink-0 rounded-lg px-3.5 py-1.5 text-sm font-semibold transition", t.id === tab ? "bg-[#F59E0B] text-[#0B131E]" : "text-slate-600 hover:text-slate-900")}>
                  {t.label}
                </Link>
              ))}
            </nav>
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
            <ReceiptUploadButton variant="outline" />
            <Link href="/admin/estoque/importar-xml" className={buttonVariants({ variant: "primary", size: "md" })}>
              <FileUp className="h-4 w-4" /> Importar XML de compra
            </Link>
            </div>
          }
        />

        <LowStockAlert tenantId={session.tenantId} />

        {tab === "insumos" ? (
          <IngredientsManager
            accounts={cmvAccounts}
            ingredients={ingredients.map((i) => ({
              id: i.id,
              name: i.name,
              sku: i.sku,
              baseUnit: i.baseUnit,
              currentStockBaseQty: i.currentStockBaseQty,
              minStockBaseQty: i.minStockBaseQty,
              averageCostMicro: i.averageCostMicro,
              accountId: i.accountId,
              active: i.active,
            }))}
          />
        ) : null}

        {tab === "fichas" ? <RecipesSection tenantId={session.tenantId} ingredients={ingredients.filter((i) => i.active)} /> : null}
        {tab === "movimentos" ? <MovementsSection tenantId={session.tenantId} /> : null}
      </div>
    </AdminShell>
  );
}

async function RecipesSection({ tenantId, ingredients }: { tenantId: string; ingredients: Awaited<ReturnType<typeof loadIngredients>> }) {
  const { targets, recipes } = await loadRecipeEditorData(tenantId);
  return (
    <RecipesEditor
      targets={targets}
      recipes={recipes}
      ingredients={ingredients.map((i) => ({ id: i.id, name: i.name, baseUnit: i.baseUnit, averageCostMicro: i.averageCostMicro }))}
    />
  );
}

async function MovementsSection({ tenantId }: { tenantId: string }) {
  const rows = await loadRecentMovements(tenantId, 150);
  if (rows.length === 0) return <p className="rounded-2xl border border-slate-200/80 bg-white p-8 text-center text-sm text-slate-500">Sem movimentações ainda.</p>;
  return (
    <section className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white shadow-sm">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="text-left text-xs text-slate-500">
          <tr>
            <th className="px-4 py-2 font-semibold">Quando</th>
            <th className="px-2 py-2 font-semibold">Insumo</th>
            <th className="px-2 py-2 font-semibold">Tipo <InfoTip>O que causou a movimentação: compra (entrada), venda (baixa pela ficha técnica), cancelamento (devolve ao estoque), perda ou ajuste de contagem.</InfoTip></th>
            <th className="px-2 py-2 text-right font-semibold">Quantidade <InfoTip>Verde = entrou no estoque, vermelho = saiu.</InfoTip></th>
            <th className="px-4 py-2 text-right font-semibold">Valor <InfoTip>Quanto a movimentação vale, ao custo médio do momento. Em compras, é o valor pago.</InfoTip></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((m) => (
            <tr key={m.id}>
              <td className="px-4 py-2 tabular-nums text-slate-500">{new Date(m.createdAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}</td>
              <td className="px-2 py-2 font-medium">{m.ingredientName}</td>
              <td className="px-2 py-2">{MOVEMENT_LABELS[m.type] ?? m.type}</td>
              <td className={cn("px-2 py-2 text-right font-semibold tabular-nums", m.qtyBaseUnit < 0 ? "text-rose-700" : "text-emerald-700")}>
                {m.qtyBaseUnit > 0 ? "+" : ""}
                {formatBaseQty(m.qtyBaseUnit, m.baseUnit as "G" | "ML" | "UN")}
              </td>
              <td className="px-4 py-2 text-right tabular-nums text-slate-600">{formatCents(m.totalCostCents)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
