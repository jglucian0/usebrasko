"use client";

import { Pencil, Plus, Scale } from "lucide-react";
import { useState } from "react";

import { adjustStock, createIngredient, updateIngredient } from "@/actions/inventory-admin";
import { FormField } from "@/components/admin/form-field";
import { reaisToCents } from "@/components/admin/money";
import { Toast, type ToastState } from "@/components/admin/toast";
import { useRunAction } from "@/components/admin/use-run-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { BASE_UNIT_LABELS, BASE_UNITS, formatBaseQty, formatCostPerUnit, priceToMicroPerBase, type BaseUnit } from "@/core/inventory/units";
import { cn, formatCents } from "@/lib/utils";
import { costCents } from "@/core/inventory/weighted-average";

const selectCls = "h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500";
const inputCls = "border-slate-300 bg-white text-slate-900";

export type IngredientView = {
  id: string;
  name: string;
  sku: string | null;
  baseUnit: BaseUnit;
  currentStockBaseQty: number;
  minStockBaseQty: number;
  averageCostMicro: number;
  accountId: string;
  active: boolean;
};
export type CmvAccountOption = { id: string; code: string; name: string };

/** Unidade em que o preço é digitado: por kg, por litro ou por unidade. */
const PRICE_UNIT: Record<BaseUnit, string> = { G: "KG", ML: "L", UN: "UN" };
const PRICE_LABEL: Record<BaseUnit, string> = { G: "por kg", ML: "por litro", UN: "por unidade" };

type Draft = { id: string | null; name: string; sku: string; baseUnit: BaseUnit; min: string; price: string; accountId: string; active: boolean };
type Adjust = { ingredient: IngredientView; kind: "WASTE" | "COUNT"; qty: string };

export function IngredientsManager({ ingredients, accounts }: { ingredients: IngredientView[]; accounts: CmvAccountOption[] }) {
  const { run, isPending } = useRunAction();
  const [toast, setToast] = useState<ToastState>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [adjust, setAdjust] = useState<Adjust | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showInactive, setShowInactive] = useState(false);

  const visible = ingredients.filter((i) => showInactive || i.active);
  const stockValue = ingredients.reduce((s, i) => s + costCents(Math.max(0, i.currentStockBaseQty), i.averageCostMicro), 0);

  function openNew() {
    setError(null);
    setDraft({ id: null, name: "", sku: "", baseUnit: "G", min: "", price: "", accountId: accounts[0]?.id ?? "", active: true });
  }
  function openEdit(i: IngredientView) {
    setError(null);
    setDraft({ id: i.id, name: i.name, sku: i.sku ?? "", baseUnit: i.baseUnit, min: String(i.minStockBaseQty || ""), price: "", accountId: i.accountId, active: i.active });
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!draft) return;
    const min = draft.min.trim() === "" ? 0 : Number(draft.min.replace(",", "."));
    if (!Number.isInteger(min) || min < 0) return setError(`O estoque mínimo deve ser um número inteiro em ${BASE_UNIT_LABELS[draft.baseUnit]}.`);
    run(
      async () => {
        let result;
        if (draft.id) {
          result = await updateIngredient({ id: draft.id, name: draft.name, sku: draft.sku.trim() || null, minStockBaseQty: min, accountId: draft.accountId, active: draft.active });
        } else {
          const priceCents = draft.price.trim() === "" ? 0 : reaisToCents(draft.price);
          if (priceCents === null) {
            setError("Custo inicial inválido.");
            return { ok: false as const, error: "Custo inicial inválido." };
          }
          result = await createIngredient({
            name: draft.name,
            sku: draft.sku.trim() || null,
            baseUnit: draft.baseUnit,
            minStockBaseQty: min,
            averageCostMicro: priceCents === 0 ? 0 : priceToMicroPerBase(priceCents, PRICE_UNIT[draft.baseUnit]),
            accountId: draft.accountId,
          });
        }
        if (!result.ok) setError(result.error);
        return result;
      },
      () => {
        setDraft(null);
        setToast({ kind: "success", message: "Insumo salvo." });
      },
    );
  }

  function submitAdjust(event: React.FormEvent) {
    event.preventDefault();
    if (!adjust) return;
    const qty = Number(adjust.qty.replace(",", "."));
    if (!Number.isInteger(qty) || qty < (adjust.kind === "WASTE" ? 1 : 0)) {
      return setError(`Informe a quantidade inteira em ${BASE_UNIT_LABELS[adjust.ingredient.baseUnit]}.`);
    }
    run(
      async () => {
        const result = await adjustStock(
          adjust.kind === "WASTE"
            ? { kind: "WASTE", ingredientId: adjust.ingredient.id, qty }
            : { kind: "COUNT", ingredientId: adjust.ingredient.id, countedQty: qty },
        );
        if (!result.ok) setError(result.error);
        return result;
      },
      (data) => {
        setAdjust(null);
        setToast({ kind: "success", message: data.changed ? "Estoque atualizado no Kardex." : "O saldo já estava igual à contagem." });
      },
    );
  }

  return (
    <div className="space-y-4">
      <Toast toast={toast} onDismiss={() => setToast(null)} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button type="button" onClick={openNew} disabled={accounts.length === 0}>
            <Plus className="h-4 w-4" /> Novo insumo
          </Button>
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} className="h-4 w-4 accent-amber-500" />
            Mostrar inativos
          </label>
        </div>
        <p className="text-sm text-slate-500">
          Valor em estoque: <span className="font-extrabold text-slate-900">{formatCents(stockValue)}</span>
        </p>
      </div>

      <section className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        {visible.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-500">Nenhum insumo cadastrado. Cadastre os insumos para montar as fichas técnicas e importar notas.</p>
        ) : (
          <table className="w-full min-w-[760px] text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="px-4 py-2 font-semibold">Insumo</th>
                <th className="px-2 py-2 text-right font-semibold">Saldo</th>
                <th className="px-2 py-2 text-right font-semibold">Mínimo</th>
                <th className="px-2 py-2 text-right font-semibold">Custo médio</th>
                <th className="px-2 py-2 text-right font-semibold">Valor</th>
                <th className="w-28 px-2 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visible.map((i) => {
                const low = i.active && i.minStockBaseQty > 0 && i.currentStockBaseQty <= i.minStockBaseQty;
                return (
                  <tr key={i.id} className={cn(!i.active && "opacity-50")}>
                    <td className="px-4 py-2.5 font-medium">
                      {i.name}
                      {i.sku ? <span className="ml-2 text-xs text-slate-400">{i.sku}</span> : null}
                    </td>
                    <td className={cn("px-2 py-2.5 text-right font-semibold tabular-nums", low && "text-rose-700")}>
                      {formatBaseQty(i.currentStockBaseQty, i.baseUnit)}
                      {low ? <span className="ml-1 rounded-full bg-rose-50 px-1.5 text-[10px] font-bold uppercase">{i.currentStockBaseQty <= 0 ? "esgotado" : "baixo"}</span> : null}
                    </td>
                    <td className="px-2 py-2.5 text-right tabular-nums text-slate-500">{i.minStockBaseQty > 0 ? formatBaseQty(i.minStockBaseQty, i.baseUnit) : "—"}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums">{i.averageCostMicro > 0 ? formatCostPerUnit(i.averageCostMicro, i.baseUnit) : "—"}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums">{formatCents(costCents(Math.max(0, i.currentStockBaseQty), i.averageCostMicro))}</td>
                    <td className="px-2 py-2.5 text-right">
                      <span className="inline-flex gap-1">
                        <button type="button" aria-label="Contagem ou perda" title="Contagem física / perda" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" onClick={() => { setError(null); setAdjust({ ingredient: i, kind: "COUNT", qty: String(i.currentStockBaseQty) }); }}>
                          <Scale className="h-4 w-4" />
                        </button>
                        <button type="button" aria-label="Editar insumo" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" onClick={() => openEdit(i)}>
                          <Pencil className="h-4 w-4" />
                        </button>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <Sheet open={draft !== null} onOpenChange={(open) => !open && setDraft(null)} title="Insumo" side="right">
        {draft ? (
          <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
            <div className="space-y-4 overflow-y-auto p-5 pt-14">
              <h2 className="text-lg font-extrabold">{draft.id ? "Editar insumo" : "Novo insumo"}</h2>
              <FormField label="Nome">
                <Input className={inputCls} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} required maxLength={80} placeholder="Ex.: Carne bovina 120 g" />
              </FormField>
              <div className="grid grid-cols-2 gap-4">
                <FormField label="Código (SKU)">
                  <Input className={inputCls} value={draft.sku} onChange={(e) => setDraft({ ...draft, sku: e.target.value })} maxLength={40} />
                </FormField>
                <FormField label="Unidade base" hint={draft.id ? "Não muda depois de criado." : "O saldo é guardado nela."}>
                  <select className={selectCls} value={draft.baseUnit} disabled={draft.id !== null} onChange={(e) => setDraft({ ...draft, baseUnit: e.target.value as BaseUnit })}>
                    {BASE_UNITS.map((u) => (
                      <option key={u} value={u}>{u === "G" ? "Gramas (g)" : u === "ML" ? "Mililitros (ml)" : "Unidades (un)"}</option>
                    ))}
                  </select>
                </FormField>
              </div>
              <FormField label="Conta de CMV">
                <select className={selectCls} value={draft.accountId} onChange={(e) => setDraft({ ...draft, accountId: e.target.value })}>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.code} {a.name}</option>
                  ))}
                </select>
              </FormField>
              <FormField label={`Estoque mínimo (${BASE_UNIT_LABELS[draft.baseUnit]})`} suffix={BASE_UNIT_LABELS[draft.baseUnit]} hint="Abaixo disso o painel avisa. Zero = sem alerta.">
                <Input className={inputCls} inputMode="numeric" value={draft.min} onChange={(e) => setDraft({ ...draft, min: e.target.value })} placeholder="0" />
              </FormField>
              {!draft.id ? (
                <FormField label={`Custo inicial ${PRICE_LABEL[draft.baseUnit]}`} prefix="R$" hint="Opcional. As próximas compras (NF-e) recalculam o custo médio.">
                  <Input className={inputCls} inputMode="decimal" value={draft.price} onChange={(e) => setDraft({ ...draft, price: e.target.value })} placeholder="0,00" />
                </FormField>
              ) : (
                <label className="flex items-center gap-2 text-sm font-medium">
                  <input type="checkbox" checked={draft.active} onChange={(e) => setDraft({ ...draft, active: e.target.checked })} className="h-4 w-4 accent-amber-500" />
                  Insumo ativo
                </label>
              )}
              {error ? <p role="alert" className="text-sm font-medium text-red-600">{error}</p> : null}
            </div>
            <div className="border-t border-slate-200 p-4">
              <Button type="submit" className="w-full" disabled={isPending}>{isPending ? "Salvando…" : "Salvar insumo"}</Button>
            </div>
          </form>
        ) : null}
      </Sheet>

      <Sheet open={adjust !== null} onOpenChange={(open) => !open && setAdjust(null)} title="Contagem ou perda" side="right">
        {adjust ? (
          <form onSubmit={submitAdjust} className="flex min-h-0 flex-1 flex-col">
            <div className="space-y-4 overflow-y-auto p-5 pt-14">
              <h2 className="text-lg font-extrabold">{adjust.ingredient.name}</h2>
              <p className="text-sm text-slate-500">Saldo atual: <strong>{formatBaseQty(adjust.ingredient.currentStockBaseQty, adjust.ingredient.baseUnit)}</strong></p>
              <div className="flex rounded-xl border border-slate-200 p-1" role="group">
                {(["COUNT", "WASTE"] as const).map((k) => (
                  <button key={k} type="button" onClick={() => setAdjust({ ...adjust, kind: k, qty: k === "COUNT" ? String(adjust.ingredient.currentStockBaseQty) : "" })} className={cn("flex-1 rounded-lg px-3 py-1.5 text-sm font-semibold", adjust.kind === k ? "bg-slate-900 text-white" : "text-slate-600")}>
                    {k === "COUNT" ? "Contagem física" : "Perda / desperdício"}
                  </button>
                ))}
              </div>
              <FormField
                label={adjust.kind === "COUNT" ? `Quantidade contada (${BASE_UNIT_LABELS[adjust.ingredient.baseUnit]})` : `Quantidade perdida (${BASE_UNIT_LABELS[adjust.ingredient.baseUnit]})`}
                hint={adjust.kind === "COUNT" ? "O saldo passa a ser este valor; a diferença vira ajuste no Kardex." : "Sai do estoque ao custo médio atual."}
              >
                <Input className={inputCls} inputMode="numeric" value={adjust.qty} onChange={(e) => setAdjust({ ...adjust, qty: e.target.value })} required />
              </FormField>
              {error ? <p role="alert" className="text-sm font-medium text-red-600">{error}</p> : null}
            </div>
            <div className="border-t border-slate-200 p-4">
              <Button type="submit" className="w-full" disabled={isPending}>{isPending ? "Salvando…" : "Registrar"}</Button>
            </div>
          </form>
        ) : null}
      </Sheet>
    </div>
  );
}
