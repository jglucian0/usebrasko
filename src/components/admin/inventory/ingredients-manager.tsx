"use client";

import { Pencil, Plus, Scale, ShoppingCart } from "lucide-react";
import { useState } from "react";

import { adjustStock, createIngredient, recordPurchaseAction, updateIngredient } from "@/actions/inventory-admin";
import { FormField } from "@/components/admin/form-field";
import { InfoTip } from "@/components/admin/info-tip";
import { reaisToCents } from "@/components/admin/money";
import { Toast, type ToastState } from "@/components/admin/toast";
import { useRunAction } from "@/components/admin/use-run-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import type { FinancePaymentMethod } from "@/core/finance/chart-of-accounts";
import { BASE_UNIT_LABELS, BASE_UNITS, convertPurchaseQty, formatBaseQty, formatCostPerUnit, priceToMicroPerBase, type BaseUnit } from "@/core/inventory/units";
import { cn, formatCents } from "@/lib/utils";
import { applyPurchase, costCents } from "@/core/inventory/weighted-average";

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
type Purchase = { ingredient: IngredientView; qty: string; unit: string; factor: string; total: string; date: string; paid: boolean; method: FinancePaymentMethod };

/** Unidades de compra por unidade base; "EMB" = embalagem (caixa, pacote, fardo), com o fator informado. */
const PURCHASE_UNITS: Record<BaseUnit, { value: string; label: string }[]> = {
  G: [{ value: "KG", label: "kg" }, { value: "G", label: "g" }, { value: "EMB", label: "Embalagem (caixa, pacote…)" }],
  ML: [{ value: "L", label: "litros" }, { value: "ML", label: "ml" }, { value: "EMB", label: "Embalagem (caixa, fardo…)" }],
  UN: [{ value: "UN", label: "unidades" }, { value: "EMB", label: "Embalagem (caixa, fardo…)" }],
};
const PAY_METHODS: { value: FinancePaymentMethod; label: string }[] = [
  { value: "PIX", label: "PIX" },
  { value: "CASH", label: "Dinheiro" },
  { value: "DEBIT_CARD", label: "Cartão de débito" },
  { value: "CREDIT_CARD", label: "Cartão de crédito" },
  { value: "TRANSFER", label: "Transferência" },
  { value: "BOLETO", label: "Boleto" },
];
const todayIso = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

export function IngredientsManager({ ingredients, accounts }: { ingredients: IngredientView[]; accounts: CmvAccountOption[] }) {
  const { run, isPending } = useRunAction();
  const [toast, setToast] = useState<ToastState>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [adjust, setAdjust] = useState<Adjust | null>(null);
  const [purchase, setPurchase] = useState<Purchase | null>(null);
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

  function openPurchase(i: IngredientView) {
    setError(null);
    setPurchase({ ingredient: i, qty: "", unit: PURCHASE_UNITS[i.baseUnit][0].value, factor: "", total: "", date: todayIso(), paid: true, method: "PIX" });
  }

  /** Mesma conta do servidor, só para mostrar o efeito (estoque novo e custo médio novo) antes de salvar. */
  function purchasePreview(p: Purchase) {
    const qty = Number(p.qty.replace(",", "."));
    const cents = reaisToCents(p.total);
    const factor = p.unit === "EMB" ? (p.factor.trim() === "" ? undefined : Number(p.factor.replace(",", "."))) : null;
    if (!Number.isFinite(qty) || qty <= 0 || cents === null || cents <= 0) return { ok: false as const, text: "" };
    if (factor === undefined) return { ok: false as const, text: "Informe quantas unidades tem 1 embalagem." };
    const conv = convertPurchaseQty({ qty, unit: p.unit, target: p.ingredient.baseUnit, factor });
    if (!conv.ok) return { ok: false as const, text: "Quantidade ou fator inválido." };
    const next = applyPurchase({ qty: p.ingredient.currentStockBaseQty, avgCostMicro: p.ingredient.averageCostMicro }, { qty: conv.baseQty, totalCostCents: cents });
    const before = p.ingredient.averageCostMicro > 0 ? formatCostPerUnit(p.ingredient.averageCostMicro, p.ingredient.baseUnit) : "—";
    return {
      ok: true as const,
      text: `Entram ${formatBaseQty(conv.baseQty, p.ingredient.baseUnit)} (saldo vai para ${formatBaseQty(next.qty, p.ingredient.baseUnit)}). Custo médio: ${before} → ${formatCostPerUnit(next.avgCostMicro, p.ingredient.baseUnit)}.`,
    };
  }

  function submitPurchase(event: React.FormEvent) {
    event.preventDefault();
    if (!purchase) return;
    const qty = Number(purchase.qty.replace(",", "."));
    const cents = reaisToCents(purchase.total);
    const factor = purchase.unit === "EMB" ? Number(purchase.factor.replace(",", ".")) : null;
    if (!Number.isFinite(qty) || qty <= 0) return setError("Informe a quantidade comprada.");
    if (cents === null || cents <= 0) return setError("Informe o valor total pago.");
    if (factor !== null && (!Number.isFinite(factor) || factor <= 0)) return setError("Informe quantas unidades tem 1 embalagem.");
    run(
      async () => {
        const result = await recordPurchaseAction({
          ingredientId: purchase.ingredient.id,
          qty,
          unit: purchase.unit,
          factor,
          totalCents: cents,
          date: purchase.date,
          paid: purchase.paid,
          paymentMethod: purchase.paid ? purchase.method : null,
        });
        if (!result.ok) setError(result.error);
        return result;
      },
      () => {
        setPurchase(null);
        setToast({ kind: "success", message: "Compra lançada: estoque, custo médio e DRE atualizados." });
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
          <InfoTip className="ml-1">Quanto dinheiro está parado no estoque agora: saldo de cada insumo × custo médio dele, somado.</InfoTip>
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
                <th className="px-2 py-2 text-right font-semibold">Saldo <InfoTip>Quanto você tem agora. Cada venda baixa pela ficha técnica; cada compra dá entrada.</InfoTip></th>
                <th className="px-2 py-2 text-right font-semibold">Mínimo <InfoTip>Quando o saldo chegar neste valor, o painel avisa que precisa comprar. Zero = sem alerta.</InfoTip></th>
                <th className="px-2 py-2 text-right font-semibold">Custo médio <InfoTip>Preço médio pago por unidade, considerando todas as compras. Se você compra várias vezes por preços diferentes, o sistema recalcula a média a cada compra (quem comprou mais pesa mais).</InfoTip></th>
                <th className="px-2 py-2 text-right font-semibold">Valor <InfoTip>Saldo × custo médio: quanto vale o que está no estoque deste insumo.</InfoTip></th>
                <th className="w-36 px-2 py-2" />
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
                        <button type="button" aria-label="Lançar compra" title="Lançar compra (sem nota)" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" onClick={() => openPurchase(i)}>
                          <ShoppingCart className="h-4 w-4" />
                        </button>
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
                <FormField label="Unidade base" info="A menor unidade em que o saldo é guardado: gramas para o que se pesa, ml para líquidos e unidades para o que se conta. As compras em kg, litro ou caixa são convertidas para ela sozinhas." hint={draft.id ? "Não muda depois de criado." : "O saldo é guardado nela."}>
                  <select className={selectCls} value={draft.baseUnit} disabled={draft.id !== null} onChange={(e) => setDraft({ ...draft, baseUnit: e.target.value as BaseUnit })}>
                    {BASE_UNITS.map((u) => (
                      <option key={u} value={u}>{u === "G" ? "Gramas (g)" : u === "ML" ? "Mililitros (ml)" : "Unidades (un)"}</option>
                    ))}
                  </select>
                </FormField>
              </div>
              <FormField label="Conta de CMV" info="CMV é o custo do que você vende. Esta conta decide onde as compras deste insumo aparecem na DRE: 3.01 para ingredientes e bebidas, 3.02 para embalagens e descartáveis.">
                <select className={selectCls} value={draft.accountId} onChange={(e) => setDraft({ ...draft, accountId: e.target.value })}>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.code} {a.name}</option>
                  ))}
                </select>
              </FormField>
              <FormField label={`Estoque mínimo (${BASE_UNIT_LABELS[draft.baseUnit]})`} info="O nível de alerta. Quando o saldo ficar igual ou abaixo dele, o painel avisa que está acabando." suffix={BASE_UNIT_LABELS[draft.baseUnit]} hint="Abaixo disso o painel avisa. Zero = sem alerta.">
                <Input className={inputCls} inputMode="numeric" value={draft.min} onChange={(e) => setDraft({ ...draft, min: e.target.value })} placeholder="0" />
              </FormField>
              {!draft.id ? (
                <FormField label={`Custo inicial ${PRICE_LABEL[draft.baseUnit]}`} info="O preço que você paga hoje, só para começar. A partir da primeira compra lançada, o custo médio passa a ser calculado pelas compras reais." prefix="R$" hint="Opcional. As próximas compras (NF-e) recalculam o custo médio.">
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

      <Sheet open={purchase !== null} onOpenChange={(open) => !open && setPurchase(null)} title="Lançar compra" side="right">
        {purchase ? (
          <form onSubmit={submitPurchase} className="flex min-h-0 flex-1 flex-col">
            <div className="space-y-4 overflow-y-auto p-5 pt-14">
              <h2 className="text-lg font-extrabold">Compra de {purchase.ingredient.name}</h2>
              <p className="text-sm text-slate-500">
                Saldo atual: <strong>{formatBaseQty(purchase.ingredient.currentStockBaseQty, purchase.ingredient.baseUnit)}</strong> · custo médio:{" "}
                <strong>{purchase.ingredient.averageCostMicro > 0 ? formatCostPerUnit(purchase.ingredient.averageCostMicro, purchase.ingredient.baseUnit) : "—"}</strong>
              </p>
              <div className="grid grid-cols-2 gap-4">
                <FormField label="Quantidade comprada" info="Quanto veio nesta compra, na unidade escolhida ao lado. Ex.: 24 (unidades) ou 2,5 (kg).">
                  <Input className={inputCls} inputMode="decimal" value={purchase.qty} onChange={(e) => setPurchase({ ...purchase, qty: e.target.value })} required />
                </FormField>
                <FormField label="Unidade">
                  <select className={selectCls} value={purchase.unit} onChange={(e) => setPurchase({ ...purchase, unit: e.target.value })}>
                    {PURCHASE_UNITS[purchase.ingredient.baseUnit].map((u) => (
                      <option key={u.value} value={u.value}>{u.label}</option>
                    ))}
                  </select>
                </FormField>
              </div>
              {purchase.unit === "EMB" ? (
                <FormField label={`1 embalagem = quantos ${BASE_UNIT_LABELS[purchase.ingredient.baseUnit]}?`} info="Ex.: uma caixa com 12 latas = 12 (un); um pacote de 500 g = 500 (g).">
                  <Input className={inputCls} inputMode="decimal" value={purchase.factor} onChange={(e) => setPurchase({ ...purchase, factor: e.target.value })} required />
                </FormField>
              ) : null}
              <FormField label="Valor total pago" prefix="R$" info="O total que saiu do bolso por TODA a quantidade acima (não o preço de uma unidade). O sistema calcula o preço por unidade sozinho.">
                <Input className={inputCls} inputMode="decimal" value={purchase.total} onChange={(e) => setPurchase({ ...purchase, total: e.target.value })} placeholder="0,00" required />
              </FormField>
              <FormField label="Data da compra" info="A compra entra na DRE do mês desta data. Meses já fechados não aceitam lançamento.">
                <Input className={inputCls} type="date" value={purchase.date} onChange={(e) => setPurchase({ ...purchase, date: e.target.value })} required />
              </FormField>
              <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={purchase.paid} onChange={(e) => setPurchase({ ...purchase, paid: e.target.checked })} className="h-4 w-4 accent-amber-500" />
                Já foi pago
              </label>
              {purchase.paid ? (
                <FormField label="Forma de pagamento">
                  <select className={selectCls} value={purchase.method} onChange={(e) => setPurchase({ ...purchase, method: e.target.value as FinancePaymentMethod })}>
                    {PAY_METHODS.map((m) => (
                      <option key={m.value} value={m.value}>{m.label}</option>
                    ))}
                  </select>
                </FormField>
              ) : null}
              {(() => {
                const pv = purchasePreview(purchase);
                return pv.text ? <p className={cn("rounded-xl px-3 py-2 text-xs font-semibold", pv.ok ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800")}>{pv.text}</p> : null;
              })()}
              {error ? <p role="alert" className="text-sm font-medium text-red-600">{error}</p> : null}
            </div>
            <div className="border-t border-slate-200 p-4">
              <Button type="submit" className="w-full" disabled={isPending}>{isPending ? "Lançando…" : "Lançar compra"}</Button>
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
                info={adjust.kind === "COUNT" ? "Use depois de contar o estoque na prateleira: o saldo vira o número que você contou e a diferença fica registrada. Não serve para registrar compra (use o carrinho na linha do insumo)." : "Use para o que estragou, caiu ou foi descartado. Sai do estoque e vira perda ao custo médio."}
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
