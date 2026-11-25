"use client";

import { Layers, Plus, Trash2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";

import { saveRecipeAction } from "@/actions/inventory-admin";
import { InfoTip } from "@/components/admin/info-tip";
import { Toast, type ToastState } from "@/components/admin/toast";
import { useRunAction } from "@/components/admin/use-run-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { computeOrderConsumption, type RecipeBook, type RecipeEntry } from "@/core/inventory/recipe-consumption";
import { findRecipeCycle } from "@/core/inventory/recipe-graph";
import { BASE_UNIT_LABELS, formatCostPerUnit, type BaseUnit } from "@/core/inventory/units";
import { cn, formatCents } from "@/lib/utils";

const selectCls = "h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500";
const inputCls = "h-10 border-slate-300 bg-white text-slate-900";

type Target = {
  kind: "PRODUCT" | "ADDON";
  id: string;
  name: string;
  group: string;
  /** Adicional que o cardápio repete em vários produtos: todas as cópias (a ficha vale para todas). */
  memberIds?: string[];
  usedIn?: string[];
  divergent?: boolean;
};
type IngredientOpt = { id: string; name: string; baseUnit: BaseUnit; averageCostMicro: number };
type SavedLine = { ingredientId?: string | null; componentProductId?: string | null; netQty: number; wasteFactor: number };
/** `ref` = "" (nada escolhido) | "i:<insumo>" | "p:<produto usado como componente>". */
type Line = { ref: string; netQty: string; wasteFactor: string };

const keyOf = (t: Pick<Target, "kind" | "id">) => `${t.kind}:${t.id}`;
const factorText = (n: number) => n.toFixed(2).replace(".", ",");
const refOf = (l: SavedLine) => (l.componentProductId ? `p:${l.componentProductId}` : l.ingredientId ? `i:${l.ingredientId}` : "");

export function RecipesEditor({
  targets,
  recipes,
  ingredients,
}: {
  targets: Target[];
  recipes: Record<string, SavedLine[]>;
  ingredients: IngredientOpt[];
}) {
  const { run, isPending } = useRunAction();
  const [toast, setToast] = useState<ToastState>(null);
  const [selected, setSelected] = useState<Target | null>(null);
  const editorRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLElement>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");

  const byId = useMemo(() => new Map(ingredients.map((i) => [i.id, i])), [ingredients]);
  const products = useMemo(() => targets.filter((t) => t.kind === "PRODUCT"), [targets]);
  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const avgCost = useMemo(() => new Map(ingredients.map((i) => [i.id, i.averageCostMicro])), [ingredients]);

  const groups = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const map = new Map<string, Target[]>();
    for (const t of targets) {
      if (q && !t.name.toLowerCase().includes(q)) continue;
      map.set(t.group, [...(map.get(t.group) ?? []), t]);
    }
    return [...map];
  }, [targets, filter]);

  /** Fichas salvas como "livro de receitas" (mesma estrutura da baixa de estoque), para custo e para evitar ciclo. */
  const savedBook = useMemo(() => {
    const prods = new Map<string, RecipeEntry[]>();
    const adds = new Map<string, RecipeEntry[]>();
    for (const [key, saved] of Object.entries(recipes)) {
      const [kind, id] = key.split(":");
      const entries: RecipeEntry[] = saved.flatMap((l): RecipeEntry[] =>
        l.componentProductId
          ? [{ componentProductId: l.componentProductId, qty: l.netQty }]
          : l.ingredientId
            ? [{ ingredientId: l.ingredientId, netQty: l.netQty, wasteFactor: l.wasteFactor }]
            : [],
      );
      (kind === "PRODUCT" ? prods : adds).set(id, entries);
    }
    return { prods, adds };
  }, [recipes]);

  /** Produtos que dá para usar como componente aqui: nunca o próprio nem um que já use este (fecharia um ciclo). */
  const componentOptions = useMemo(() => {
    if (!selected) return [];
    const graph = new Map<string, string[]>();
    for (const [id, entries] of savedBook.prods) {
      graph.set(id, entries.flatMap((e) => ("componentProductId" in e ? [e.componentProductId] : [])));
    }
    graph.delete(selected.id); // a ficha deste produto está sendo substituída
    return products.filter((p) => p.id !== selected.id && !findRecipeCycle(selected.id, [p.id], graph));
  }, [selected, savedBook, products]);

  function pick(t: Target) {
    setError(null);
    setSelected(t);
    // No celular a ficha fica abaixo da lista: leva a tela até ela.
    if (typeof window !== "undefined" && window.matchMedia("(max-width: 1023px)").matches) {
      requestAnimationFrame(() => editorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
    setLines((recipes[keyOf(t)] ?? []).map((l) => ({ ref: refOf(l), netQty: String(l.netQty), wasteFactor: factorText(l.wasteFactor) })));
  }

  const parsed = lines.map((l) => ({
    kind: l.ref.startsWith("p:") ? ("PRODUCT" as const) : ("INGREDIENT" as const),
    id: l.ref.slice(2),
    netQty: Number(l.netQty.replace(",", ".")),
    wasteFactor: Number(l.wasteFactor.replace(",", ".")),
  }));

  /** Livro com a ficha em edição no lugar da salva: o custo mostrado é o da baixa de estoque de verdade. */
  const draftBook: RecipeBook | null = (() => {
    if (!selected) return null;
    const entries: RecipeEntry[] = parsed.flatMap((l): RecipeEntry[] => {
      if (!l.id || !(l.netQty > 0)) return [];
      if (l.kind === "PRODUCT") return [{ componentProductId: l.id, qty: l.netQty }];
      return l.wasteFactor >= 1 ? [{ ingredientId: l.id, netQty: l.netQty, wasteFactor: l.wasteFactor }] : [];
    });
    const prods = new Map(savedBook.prods);
    const adds = new Map(savedBook.adds);
    (selected.kind === "PRODUCT" ? prods : adds).set(selected.id, entries);
    return { products: prods, addons: adds };
  })();

  /** Custo teórico de UMA unidade do item ao custo médio atual (informativo). */
  const recipeCost =
    selected && draftBook
      ? computeOrderConsumption(
          selected.kind === "PRODUCT"
            ? [{ productId: selected.id, quantity: 1, addons: [] }]
            : [{ productId: null, quantity: 1, addons: [{ addonId: selected.id, quantity: 1 }] }],
          draftBook,
          avgCost,
        ).theoreticalCmvCents
      : 0;

  /** Custo de uma unidade de um produto (pela ficha dele), para mostrar na linha de componente. */
  function productUnitCost(productId: string): number {
    return computeOrderConsumption([{ productId, quantity: 1, addons: [] }], { products: draftBook?.products ?? savedBook.prods, addons: savedBook.adds }, avgCost).theoreticalCmvCents;
  }

  function save() {
    if (!selected) return;
    for (const l of parsed) {
      if (!l.id) return setError("Escolha o insumo ou o produto de cada linha.");
      if (!Number.isInteger(l.netQty) || l.netQty < 1) return setError("A quantidade deve ser um número inteiro maior que zero.");
      if (l.kind === "INGREDIENT" && !(l.wasteFactor >= 1)) return setError("O fator de correção não pode ser menor que 1,00.");
    }
    run(
      async () => {
        const result = await saveRecipeAction({
          kind: selected.kind,
          id: selected.id,
          ...(selected.kind === "ADDON" && selected.memberIds ? { memberIds: selected.memberIds } : {}),
          lines: parsed.map((l) =>
            l.kind === "PRODUCT"
              ? { componentProductId: l.id, ingredientId: null, netQty: l.netQty, wasteFactor: 1 }
              : { ingredientId: l.id, componentProductId: null, netQty: l.netQty, wasteFactor: l.wasteFactor },
          ),
        });
        if (!result.ok) setError(result.error);
        return result;
      },
      () => setToast({ kind: "success", message: `Ficha de ${selected.name} salva.` }),
    );
  }

  const usedRefs = new Set(lines.map((l) => l.ref));
  const setLine = (index: number, patch: Partial<Line>) => setLines(lines.map((x, i) => (i === index ? { ...x, ...patch } : x)));

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[18rem_1fr]">
      <Toast toast={toast} onDismiss={() => setToast(null)} />
      <aside ref={listRef} className="scroll-mt-20 space-y-2 rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm lg:max-h-[70vh] lg:overflow-y-auto">
        <Input className={inputCls} placeholder="Buscar produto ou adicional" value={filter} onChange={(e) => setFilter(e.target.value)} />
        {groups.map(([group, list]) => (
          <div key={group}>
            <p className="px-2 pt-2 text-xs font-bold uppercase tracking-wide text-slate-400">{group}</p>
            <ul>
              {list.map((t) => {
                const has = (recipes[keyOf(t)]?.length ?? 0) > 0;
                const copies = t.memberIds?.length ?? 1;
                return (
                  <li key={keyOf(t)}>
                    <button type="button" onClick={() => pick(t)} className={cn("flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-sm", selected && keyOf(selected) === keyOf(t) ? "bg-amber-100 font-semibold" : "hover:bg-slate-50")}>
                      <span className="min-w-0 truncate">{t.name}</span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        {copies > 1 ? <span className="rounded-full bg-slate-100 px-1.5 text-[10px] font-bold text-slate-500" title={`Aparece em ${copies} produtos: a ficha vale para todos`}>×{copies}</span> : null}
                        <span
                          className={cn("h-2 w-2 rounded-full", t.divergent && has ? "bg-amber-500" : has ? "bg-emerald-500" : "bg-slate-300")}
                          title={t.divergent && has ? "Algumas cópias estão sem ficha ou diferentes: salve para igualar" : has ? "Tem ficha técnica" : "Sem ficha"}
                        />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        {groups.length === 0 ? <p className="p-3 text-sm text-slate-500">Nada encontrado.</p> : null}
      </aside>

      <section ref={editorRef} className="scroll-mt-20 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
        {!selected ? (
          <p className="p-8 text-center text-sm text-slate-500">Escolha um produto ou adicional na lista para montar a ficha técnica.</p>
        ) : (
          <div className="space-y-4">
            <button type="button" className="text-xs font-semibold text-amber-700 lg:hidden" onClick={() => listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}>
              ↑ Voltar à lista
            </button>
            <div>
              <h2 className="text-lg font-extrabold">{selected.name}</h2>
              <p className="text-xs text-slate-500">
                Quantidade líquida na receita × fator de correção = quanto sai do estoque. Ex.: 120 g líquidos com fator 1,25 baixam 150 g. Adicionais baixam a própria ficha por porção pedida.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                <strong>Combo?</strong> Em vez de repetir os insumos, escolha o próprio lanche na lista (grupo &quot;Produtos&quot;): o combo usa a ficha dele, e se você mudar a ficha do lanche o combo acompanha.
              </p>
            </div>

            {selected.memberIds && selected.memberIds.length > 1 ? (
              <p className={cn("rounded-xl px-3 py-2 text-xs", selected.divergent ? "bg-amber-50 text-amber-800" : "bg-slate-50 text-slate-600")}>
                Este adicional aparece em <strong>{selected.memberIds.length} produtos</strong> ({(selected.usedIn ?? []).slice(0, 4).join(", ")}
                {(selected.usedIn?.length ?? 0) > 4 ? ` e mais ${(selected.usedIn?.length ?? 0) - 4}` : ""}). A ficha é uma só: ao salvar, vale para todos.
                {selected.divergent ? " Algumas cópias estão sem ficha ou diferentes; ao salvar, todas ficam iguais a esta." : ""}
              </p>
            ) : null}

            {lines.length === 0 ? (
              <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Sem insumos: este item não baixa estoque.</p>
            ) : (
              <div className="grid grid-cols-[1fr_6.5rem_5.5rem_auto] items-center gap-2 pr-0 text-xs font-semibold text-slate-500">
                <span className="flex items-center gap-1.5">
                  Insumo ou produto <InfoTip>Cada ingrediente (ou embalagem) que este item usa, ou outro produto do cardápio (para combos). Cada vez que o item é vendido, a quantidade abaixo sai do estoque.</InfoTip>
                </span>
                <span className="flex items-center gap-1.5">
                  Quantidade <InfoTip>Insumo: quanto vai no produto pronto, sem contar a perda (um hambúrguer de 120 g de carne = 120). Produto: quantas unidades dele entram (combo com 2 lanches = 2).</InfoTip>
                </span>
                <span className="flex items-center gap-1.5">
                  Fator <InfoTip>Fator de correção, só para insumo: cobre perdas no preparo (aparas, cocção, sobra). 1,00 = sem perda; 1,25 = perde 25%, então 120 g líquidos baixam 150 g. Para produto não se aplica: vale a ficha dele.</InfoTip>
                </span>
                <span className="w-8" />
              </div>
            )}
            <ul className="space-y-2">
              {lines.map((l, index) => {
                const isProduct = l.ref.startsWith("p:");
                const ing = isProduct ? undefined : byId.get(l.ref.slice(2));
                const comp = isProduct ? productById.get(l.ref.slice(2)) : undefined;
                const compHasRecipe = comp ? (draftBook?.products.get(comp.id)?.length ?? 0) > 0 : false;
                return (
                  <li key={index} className="grid grid-cols-[1fr_6.5rem_5.5rem_auto] items-center gap-2">
                    <select className={selectCls} value={l.ref} onChange={(e) => setLine(index, { ref: e.target.value, wasteFactor: e.target.value.startsWith("p:") ? "1,00" : l.wasteFactor })} aria-label="Insumo ou produto">
                      <option value="">Escolha o insumo ou produto…</option>
                      <optgroup label="Insumos">
                        {ingredients.filter((i) => `i:${i.id}` === l.ref || !usedRefs.has(`i:${i.id}`)).map((i) => (
                          <option key={i.id} value={`i:${i.id}`}>{i.name}</option>
                        ))}
                      </optgroup>
                      <optgroup label="Produtos (usa a ficha dele)">
                        {componentOptions.filter((p) => `p:${p.id}` === l.ref || !usedRefs.has(`p:${p.id}`)).map((p) => {
                          const has = (savedBook.prods.get(p.id)?.length ?? 0) > 0;
                          return (
                            <option key={p.id} value={`p:${p.id}`} disabled={!has && `p:${p.id}` !== l.ref}>
                              {p.name}{has ? "" : " — sem ficha ainda"}
                            </option>
                          );
                        })}
                      </optgroup>
                    </select>
                    <div className="relative">
                      <Input className={cn(inputCls, "pr-9")} inputMode="numeric" value={l.netQty} onChange={(e) => setLine(index, { netQty: e.target.value })} aria-label="Quantidade" placeholder="0" />
                      <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-slate-400">{isProduct ? "un" : ing ? BASE_UNIT_LABELS[ing.baseUnit] : ""}</span>
                    </div>
                    {isProduct ? (
                      <span className="flex h-10 items-center justify-center rounded-xl bg-slate-50 text-xs text-slate-400" title="Produto usa a ficha dele: sem fator de correção">—</span>
                    ) : (
                      <Input className={inputCls} inputMode="decimal" value={l.wasteFactor} onChange={(e) => setLine(index, { wasteFactor: e.target.value })} aria-label="Fator de correção" title="Fator de correção (1,00 = sem perda)" />
                    )}
                    <button type="button" aria-label="Remover linha" className="rounded-lg p-2 text-rose-600 hover:bg-rose-50" onClick={() => setLines(lines.filter((_, i) => i !== index))}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                    {ing && ing.averageCostMicro > 0 ? <p className="col-span-4 -mt-1 pl-1 text-[11px] text-slate-400">Custo médio: {formatCostPerUnit(ing.averageCostMicro, ing.baseUnit)}</p> : null}
                    {comp ? (
                      <p className="col-span-4 -mt-1 flex items-center gap-1 pl-1 text-[11px] text-slate-500">
                        <Layers className="h-3 w-3" />
                        {compHasRecipe ? `Usa a ficha de ${comp.name}: custo de 1 un ≈ ${formatCents(productUnitCost(comp.id))}` : `${comp.name} ainda não tem ficha: não baixa estoque até você montar a dele.`}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
              <Button type="button" variant="outline" size="sm" className="border-slate-200 bg-white text-slate-700" onClick={() => setLines([...lines, { ref: "", netQty: "", wasteFactor: "1,00" }])} disabled={lines.length >= 60}>
                <Plus className="h-4 w-4" /> Adicionar insumo ou produto
              </Button>
              <p className="text-sm text-slate-500">
                Custo teórico da ficha: <strong className="text-slate-900">{formatCents(recipeCost)}</strong>
                <InfoTip className="ml-1">Quanto custa produzir UMA unidade deste item, somando cada insumo da ficha (quantidade × fator × custo médio atual) e, nos combos, a ficha dos produtos usados. Compare com o preço de venda para ver a margem do produto.</InfoTip>
              </p>
            </div>
            {ingredients.length === 0 && products.length === 0 ? <p className="text-sm text-amber-700">Cadastre insumos na aba Insumos antes de montar fichas.</p> : null}
            {error ? <p role="alert" className="text-sm font-medium text-red-600">{error}</p> : null}
            <Button type="button" onClick={save} disabled={isPending}>{isPending ? "Salvando…" : "Salvar ficha técnica"}</Button>
          </div>
        )}
      </section>
    </div>
  );
}
