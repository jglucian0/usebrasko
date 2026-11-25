"use client";

import { Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";

import { saveRecipeAction } from "@/actions/inventory-admin";
import { Toast, type ToastState } from "@/components/admin/toast";
import { useRunAction } from "@/components/admin/use-run-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BASE_UNIT_LABELS, formatCostPerUnit, type BaseUnit } from "@/core/inventory/units";
import { costCents } from "@/core/inventory/weighted-average";
import { cn, formatCents } from "@/lib/utils";

const selectCls = "h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500";
const inputCls = "h-10 border-slate-300 bg-white text-slate-900";

type Target = { kind: "PRODUCT" | "ADDON"; id: string; name: string; group: string };
type IngredientOpt = { id: string; name: string; baseUnit: BaseUnit; averageCostMicro: number };
type Line = { ingredientId: string; netQty: string; wasteFactor: string };

const keyOf = (t: Pick<Target, "kind" | "id">) => `${t.kind}:${t.id}`;
const factorText = (n: number) => n.toFixed(2).replace(".", ",");

export function RecipesEditor({
  targets,
  recipes,
  ingredients,
}: {
  targets: Target[];
  recipes: Record<string, { ingredientId: string; netQty: number; wasteFactor: number }[]>;
  ingredients: IngredientOpt[];
}) {
  const { run, isPending } = useRunAction();
  const [toast, setToast] = useState<ToastState>(null);
  const [selected, setSelected] = useState<Target | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");

  const byId = useMemo(() => new Map(ingredients.map((i) => [i.id, i])), [ingredients]);
  const groups = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const map = new Map<string, Target[]>();
    for (const t of targets) {
      if (q && !t.name.toLowerCase().includes(q)) continue;
      map.set(t.group, [...(map.get(t.group) ?? []), t]);
    }
    return [...map];
  }, [targets, filter]);

  function pick(t: Target) {
    setError(null);
    setSelected(t);
    setLines((recipes[keyOf(t)] ?? []).map((l) => ({ ingredientId: l.ingredientId, netQty: String(l.netQty), wasteFactor: factorText(l.wasteFactor) })));
  }

  const parsed = lines.map((l) => ({
    ingredientId: l.ingredientId,
    netQty: Number(l.netQty.replace(",", ".")),
    wasteFactor: Number(l.wasteFactor.replace(",", ".")),
  }));
  /** Custo teórico da ficha ao custo médio atual (informativo). */
  const recipeCost = parsed.reduce((sum, l) => {
    const ing = byId.get(l.ingredientId);
    if (!ing || !(l.netQty > 0) || !(l.wasteFactor >= 1)) return sum;
    return sum + costCents(Math.round(l.netQty * l.wasteFactor), ing.averageCostMicro);
  }, 0);

  function save() {
    if (!selected) return;
    for (const l of parsed) {
      if (!l.ingredientId) return setError("Escolha o insumo de cada linha.");
      if (!Number.isInteger(l.netQty) || l.netQty < 1) return setError("A quantidade líquida deve ser um número inteiro maior que zero.");
      if (!(l.wasteFactor >= 1)) return setError("O fator de correção não pode ser menor que 1,00.");
    }
    run(
      async () => {
        const result = await saveRecipeAction({ kind: selected.kind, id: selected.id, lines: parsed });
        if (!result.ok) setError(result.error);
        return result;
      },
      () => setToast({ kind: "success", message: `Ficha de ${selected.name} salva.` }),
    );
  }

  const usedIds = new Set(lines.map((l) => l.ingredientId));

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[18rem_1fr]">
      <Toast toast={toast} onDismiss={() => setToast(null)} />
      <aside className="space-y-2 rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm lg:max-h-[70vh] lg:overflow-y-auto">
        <Input className={inputCls} placeholder="Buscar produto ou adicional" value={filter} onChange={(e) => setFilter(e.target.value)} />
        {groups.map(([group, list]) => (
          <div key={group}>
            <p className="px-2 pt-2 text-xs font-bold uppercase tracking-wide text-slate-400">{group}</p>
            <ul>
              {list.map((t) => {
                const has = (recipes[keyOf(t)]?.length ?? 0) > 0;
                return (
                  <li key={keyOf(t)}>
                    <button type="button" onClick={() => pick(t)} className={cn("flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-sm", selected && keyOf(selected) === keyOf(t) ? "bg-amber-100 font-semibold" : "hover:bg-slate-50")}>
                      <span className="min-w-0 truncate">{t.name}</span>
                      <span className={cn("h-2 w-2 shrink-0 rounded-full", has ? "bg-emerald-500" : "bg-slate-300")} title={has ? "Tem ficha técnica" : "Sem ficha"} />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        {groups.length === 0 ? <p className="p-3 text-sm text-slate-500">Nada encontrado.</p> : null}
      </aside>

      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
        {!selected ? (
          <p className="p-8 text-center text-sm text-slate-500">Escolha um produto ou adicional à esquerda para montar a ficha técnica.</p>
        ) : (
          <div className="space-y-4">
            <div>
              <h2 className="text-lg font-extrabold">{selected.name}</h2>
              <p className="text-xs text-slate-500">
                Quantidade líquida na receita × fator de correção = quanto sai do estoque. Ex.: 120 g líquidos com fator 1,25 baixam 150 g. Adicionais baixam a própria ficha por porção pedida.
              </p>
            </div>

            {lines.length === 0 ? <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Sem insumos: este item não baixa estoque.</p> : null}
            <ul className="space-y-2">
              {lines.map((l, index) => {
                const ing = byId.get(l.ingredientId);
                return (
                  <li key={index} className="grid grid-cols-[1fr_6.5rem_5.5rem_auto] items-center gap-2">
                    <select className={selectCls} value={l.ingredientId} onChange={(e) => setLines(lines.map((x, i) => (i === index ? { ...x, ingredientId: e.target.value } : x)))} aria-label="Insumo">
                      <option value="">Escolha o insumo…</option>
                      {ingredients.filter((i) => i.id === l.ingredientId || !usedIds.has(i.id)).map((i) => (
                        <option key={i.id} value={i.id}>{i.name}</option>
                      ))}
                    </select>
                    <div className="relative">
                      <Input className={cn(inputCls, "pr-9")} inputMode="numeric" value={l.netQty} onChange={(e) => setLines(lines.map((x, i) => (i === index ? { ...x, netQty: e.target.value } : x)))} aria-label="Quantidade líquida" placeholder="0" />
                      <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-slate-400">{ing ? BASE_UNIT_LABELS[ing.baseUnit] : ""}</span>
                    </div>
                    <Input className={inputCls} inputMode="decimal" value={l.wasteFactor} onChange={(e) => setLines(lines.map((x, i) => (i === index ? { ...x, wasteFactor: e.target.value } : x)))} aria-label="Fator de correção" title="Fator de correção (1,00 = sem perda)" />
                    <button type="button" aria-label="Remover insumo" className="rounded-lg p-2 text-rose-600 hover:bg-rose-50" onClick={() => setLines(lines.filter((_, i) => i !== index))}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                    {ing && ing.averageCostMicro > 0 ? <p className="col-span-4 -mt-1 pl-1 text-[11px] text-slate-400">Custo médio: {formatCostPerUnit(ing.averageCostMicro, ing.baseUnit)}</p> : null}
                  </li>
                );
              })}
            </ul>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
              <Button type="button" variant="outline" size="sm" className="border-slate-200 bg-white text-slate-700" onClick={() => setLines([...lines, { ingredientId: "", netQty: "", wasteFactor: "1,00" }])} disabled={lines.length >= ingredients.length}>
                <Plus className="h-4 w-4" /> Adicionar insumo
              </Button>
              <p className="text-sm text-slate-500">
                Custo teórico da ficha: <strong className="text-slate-900">{formatCents(recipeCost)}</strong>
              </p>
            </div>
            {ingredients.length === 0 ? <p className="text-sm text-amber-700">Cadastre insumos na aba Insumos antes de montar fichas.</p> : null}
            {error ? <p role="alert" className="text-sm font-medium text-red-600">{error}</p> : null}
            <Button type="button" onClick={save} disabled={isPending}>{isPending ? "Salvando…" : "Salvar ficha técnica"}</Button>
          </div>
        )}
      </section>
    </div>
  );
}
