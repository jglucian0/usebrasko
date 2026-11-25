"use client";

import { CheckCircle2, FileUp } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";

import { importNfeAction, previewNfeAction } from "@/actions/inventory-admin";
import { FormField } from "@/components/admin/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { FinancePaymentMethod } from "@/core/finance/chart-of-accounts";
import { allocateInvoiceTotal } from "@/core/fiscal/nfe-import";
import type { ParsedNfe } from "@/core/fiscal/nfe-xml-parser";
import { BASE_UNIT_LABELS, convertPurchaseQty, formatBaseQty, suggestFactor, type BaseUnit } from "@/core/inventory/units";
import { cn, formatCents } from "@/lib/utils";

const selectCls = "h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500";
const inputCls = "h-10 border-slate-300 bg-white text-slate-900";

type IngredientOpt = { id: string; name: string; baseUnit: BaseUnit };
type Row = { ingredientId: string; factor: string; ignore: boolean };

const METHODS: { value: FinancePaymentMethod; label: string }[] = [
  { value: "PIX", label: "PIX" },
  { value: "BOLETO", label: "Boleto" },
  { value: "TRANSFER", label: "Transferência" },
  { value: "CASH", label: "Dinheiro" },
  { value: "CREDIT_CARD", label: "Cartão de crédito" },
  { value: "DEBIT_CARD", label: "Cartão de débito" },
];

const brDate = (iso: string) => iso.split("-").reverse().join("/");
const cnpjMask = (v: string) => (v.length === 14 ? v.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : v);

export function NfeImporter({ ingredients }: { ingredients: IngredientOpt[] }) {
  const [pending, startTransition] = useTransition();
  const [xml, setXml] = useState<string | null>(null);
  const [nfe, setNfe] = useState<ParsedNfe | null>(null);
  const [alreadyImported, setAlreadyImported] = useState(false);
  const [rows, setRows] = useState<Record<number, Row>>({});
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ ingredients: number; totalCents: number } | null>(null);
  const [paid, setPaid] = useState(false);
  const [settlementDate, setSettlementDate] = useState("");
  const [method, setMethod] = useState<FinancePaymentMethod>("BOLETO");

  const byId = new Map(ingredients.map((i) => [i.id, i]));

  async function onFile(file: File | undefined) {
    setError(null);
    setDone(null);
    setNfe(null);
    if (!file) return;
    if (file.size > 900_000) return setError("Arquivo maior que 900 KB: confira se é o XML da nota.");
    const text = await file.text();
    startTransition(async () => {
      const result = await previewNfeAction({ xml: text });
      if (!result.ok) return setError(result.error);
      setXml(text);
      setNfe(result.data.nfe);
      setAlreadyImported(result.data.alreadyImported);
      setSettlementDate(result.data.nfe.issuedOn);
      // Vínculos salvos por CNPJ + código do item já vêm preenchidos.
      const next: Record<number, Row> = {};
      for (const item of result.data.nfe.items) {
        const saved = result.data.mappings[item.code];
        next[item.lineNumber] = { ingredientId: saved?.ingredientId ?? "", factor: saved?.factor != null ? String(saved.factor) : "", ignore: false };
      }
      setRows(next);
    });
  }

  function update(lineNumber: number, patch: Partial<Row>) {
    setRows((r) => ({ ...r, [lineNumber]: { ...r[lineNumber], ...patch } }));
  }

  /** Mesma conversão do servidor, só para mostrar o resultado e travar o botão enquanto houver pendência. */
  function lineStatus(lineNumber: number): { ok: true; baseQty: number; unit: BaseUnit } | { ok: false; message: string } | { ok: true; ignored: true } {
    const item = nfe?.items.find((i) => i.lineNumber === lineNumber);
    const row = rows[lineNumber];
    if (!item || !row) return { ok: false, message: "" };
    if (row.ignore) return { ok: true, ignored: true };
    const ing = byId.get(row.ingredientId);
    if (!ing) return { ok: false, message: "Escolha o insumo" };
    const factor = row.factor.trim() === "" ? null : Number(row.factor.replace(",", "."));
    const r = convertPurchaseQty({ qty: item.qty, unit: item.unit, target: ing.baseUnit, factor });
    if (r.ok) return { ok: true, baseQty: r.baseQty, unit: ing.baseUnit };
    return { ok: false, message: r.reason === "NEEDS_FACTOR" ? `Informe quantos ${BASE_UNIT_LABELS[ing.baseUnit]} tem 1 ${item.unit}` : r.reason === "INCOMPATIBLE" ? `${item.unit} não converte para ${BASE_UNIT_LABELS[ing.baseUnit]}: informe o fator` : "Fator inválido" };
  }

  const statuses = nfe ? nfe.items.map((i) => lineStatus(i.lineNumber)) : [];
  const allReady = nfe !== null && statuses.every((s) => s.ok) && statuses.some((s) => s.ok && !("ignored" in s));

  // Pré-visualiza o custo rateado (frete/impostos entram no custo dos itens que viram estoque).
  const preview = (() => {
    if (!nfe) return null;
    const mappedIdx = nfe.items.map((_, i) => i).filter((i) => !rows[nfe.items[i].lineNumber]?.ignore);
    const itemsSum = nfe.items.reduce((s, i) => s + i.totalCents, 0);
    const mappedSum = mappedIdx.reduce((s, i) => s + nfe.items[i].totalCents, 0);
    const alloc = allocateInvoiceTotal(mappedIdx.map((i) => nfe.items[i].totalCents), mappedSum + (nfe.totalCents - itemsSum));
    return { extra: nfe.totalCents - itemsSum, alloc: new Map(mappedIdx.map((i, k) => [nfe.items[i].lineNumber, alloc[k]])) };
  })();

  function confirm() {
    if (!nfe || !xml) return;
    setError(null);
    startTransition(async () => {
      const result = await importNfeAction({
        xml,
        lines: nfe.items.map((item) => {
          const r = rows[item.lineNumber];
          const factor = r.factor.trim() === "" ? null : Number(r.factor.replace(",", "."));
          return { lineNumber: item.lineNumber, ingredientId: r.ignore ? null : r.ingredientId || null, factor: factor !== null && Number.isFinite(factor) ? factor : null, ignore: r.ignore };
        }),
        paid,
        settlementDate: paid ? settlementDate || nfe.issuedOn : null,
        paymentMethod: paid ? method : null,
      });
      if (!result.ok) return setError(result.error);
      setDone({ ingredients: result.data.purchasedIngredients, totalCents: result.data.totalCents });
      setNfe(null);
      setXml(null);
    });
  }

  if (done) {
    return (
      <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-emerald-900">
        <p className="flex items-center gap-2 text-lg font-extrabold">
          <CheckCircle2 className="h-6 w-6" /> Nota importada
        </p>
        <p className="text-sm">
          {done.ingredients} {done.ingredients === 1 ? "insumo recebeu" : "insumos receberam"} entrada no estoque (custo médio recalculado) e a compra de {formatCents(done.totalCents)} foi lançada na conta 3.01.
        </p>
        <div className="flex gap-2">
          <Button type="button" onClick={() => setDone(null)}>Importar outra nota</Button>
          <Link href="/admin/estoque" className="inline-flex h-11 items-center rounded-xl border border-emerald-300 px-5 text-sm font-semibold">Ver estoque</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <label className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-white p-8 text-center hover:border-amber-400">
        <FileUp className="h-8 w-8 text-amber-600" />
        <span className="font-semibold">{pending && !nfe ? "Lendo a nota…" : "Escolha o XML da NF-e de compra"}</span>
        <span className="text-xs text-slate-500">É o arquivo .xml que o fornecedor envia (não o PDF/DANFE). Nada é gravado antes de você confirmar.</span>
        <input type="file" accept=".xml,text/xml,application/xml" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
      </label>

      {error ? <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</p> : null}

      {nfe ? (
        <>
          <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-extrabold">NF-e {nfe.number} <span className="text-sm font-normal text-slate-500">série {nfe.series}</span></h2>
              <p className="text-lg font-extrabold tabular-nums">{formatCents(nfe.totalCents)}</p>
            </div>
            <p className="text-sm text-slate-600">{nfe.supplier.name} · CNPJ {cnpjMask(nfe.supplier.cnpj)} · emitida em {brDate(nfe.issuedOn)}</p>
            <p className="mt-1 break-all text-[11px] text-slate-400">Chave {nfe.accessKey}</p>
            {alreadyImported ? <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">Esta nota já foi importada: não dá para importar de novo.</p> : null}
            {preview && preview.extra !== 0 ? (
              <p className="mt-3 text-xs text-slate-500">
                O total da nota é {formatCents(Math.abs(preview.extra))} {preview.extra > 0 ? "maior" : "menor"} que a soma dos itens (frete, impostos ou desconto): essa diferença é rateada no custo dos itens que entram no estoque.
              </p>
            ) : null}
          </section>

          <section className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white shadow-sm">
            <table className="w-full min-w-[920px] text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-2 font-semibold">Item do fornecedor</th>
                  <th className="px-2 py-2 font-semibold">Comprado</th>
                  <th className="px-2 py-2 text-right font-semibold">Valor</th>
                  <th className="px-2 py-2 font-semibold">Vincular ao insumo</th>
                  <th className="px-2 py-2 font-semibold">1 {"{unid.}"} = (base)</th>
                  <th className="px-2 py-2 font-semibold">Entra no estoque</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 align-top">
                {nfe.items.map((item) => {
                  const row = rows[item.lineNumber];
                  const ing = byId.get(row?.ingredientId ?? "");
                  const status = lineStatus(item.lineNumber);
                  const auto = ing ? suggestFactor(item.unit, ing.baseUnit) : null;
                  return (
                    <tr key={item.lineNumber} className={cn(row?.ignore && "opacity-50")}>
                      <td className="px-4 py-2.5">
                        <p className="font-medium">{item.name}</p>
                        <p className="text-xs text-slate-400">cód. {item.code}</p>
                      </td>
                      <td className="px-2 py-2.5 tabular-nums">{item.qty.toLocaleString("pt-BR", { maximumFractionDigits: 4 })} {item.unit}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums">{formatCents(item.totalCents)}</td>
                      <td className="px-2 py-2.5">
                        <select className={selectCls} disabled={row?.ignore} value={row?.ingredientId ?? ""} onChange={(e) => update(item.lineNumber, { ingredientId: e.target.value })} aria-label={`Insumo para ${item.name}`}>
                          <option value="">Escolha…</option>
                          {ingredients.map((i) => (
                            <option key={i.id} value={i.id}>{i.name} ({BASE_UNIT_LABELS[i.baseUnit]})</option>
                          ))}
                        </select>
                        <label className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                          <input type="checkbox" checked={row?.ignore ?? false} onChange={(e) => update(item.lineNumber, { ignore: e.target.checked })} className="accent-amber-500" />
                          Não é estoque (frete, serviço…)
                        </label>
                      </td>
                      <td className="w-40 px-2 py-2.5">
                        {ing && !row?.ignore ? (
                          <Input className={inputCls} inputMode="decimal" placeholder={auto ? `auto (${auto})` : `${BASE_UNIT_LABELS[ing.baseUnit]} por ${item.unit}`} value={row.factor} onChange={(e) => update(item.lineNumber, { factor: e.target.value })} aria-label={`Fator de conversão de ${item.unit}`} />
                        ) : null}
                      </td>
                      <td className="px-2 py-2.5 text-xs">
                        {"ignored" in status ? (
                          <span className="text-slate-400">Fora do estoque</span>
                        ) : status.ok ? (
                          <span className="font-semibold text-emerald-700">
                            + {formatBaseQty(status.baseQty, status.unit)}
                            {preview?.alloc.get(item.lineNumber) !== undefined ? <span className="block font-normal text-slate-500">custo {formatCents(preview.alloc.get(item.lineNumber) ?? 0)}</span> : null}
                          </span>
                        ) : (
                          <span className="font-medium text-amber-700">{status.message}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>

          <section className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
            <h3 className="font-extrabold">Pagamento da compra</h3>
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} className="h-4 w-4 accent-amber-500" />
              Já foi pago
            </label>
            {paid ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField label="Data do pagamento" hint="Define o mês no regime de caixa.">
                  <Input className={inputCls} type="date" value={settlementDate} onChange={(e) => setSettlementDate(e.target.value)} />
                </FormField>
                <FormField label="Forma de pagamento">
                  <select className={selectCls} value={method} onChange={(e) => setMethod(e.target.value as FinancePaymentMethod)}>
                    {METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                  </select>
                </FormField>
              </div>
            ) : (
              <p className="text-xs text-slate-500">Sem pagamento, a compra entra como pendente no caixa (e já conta na competência da data de emissão).</p>
            )}
            <Button type="button" onClick={confirm} disabled={pending || !allReady || alreadyImported}>
              {pending ? "Importando…" : `Confirmar importação (${formatCents(nfe.totalCents)})`}
            </Button>
            {!allReady && !alreadyImported ? <p className="text-xs text-amber-700">Vincule todos os itens (ou marque como &quot;não é estoque&quot;) para confirmar.</p> : null}
          </section>
        </>
      ) : null}
    </div>
  );
}
