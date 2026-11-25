"use client";

import { CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";

import { approveReceiptAction, rejectReceiptAction } from "@/actions/inventory-admin";
import { InfoTip } from "@/components/admin/info-tip";
import { reaisToCents, centsToReais } from "@/components/admin/money";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { FinancePaymentMethod } from "@/core/finance/chart-of-accounts";
import type { ReceiptAccountCode, ReceiptItem } from "@/core/fiscal/receipt-approval";
import { BASE_UNIT_LABELS, BASE_UNITS, convertPurchaseQty, suggestFactor, type BaseUnit } from "@/core/inventory/units";
import { cn, formatCents } from "@/lib/utils";

const selectCls = "h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500";
const inputCls = "h-11 border-slate-300 bg-white text-slate-900";

export type ReviewIngredient = { id: string; name: string; baseUnit: BaseUnit };
export type ReviewItem = ReceiptItem & { suggestion: { ingredientId: string; factor: number | null; source: "MAPPING" | "NAME" } | null };

const ACCOUNTS: { code: ReceiptAccountCode; label: string }[] = [
  { code: "3.01", label: "3.01 Insumos" },
  { code: "3.02", label: "3.02 Embalagens" },
  { code: "5.06", label: "5.06 Outras despesas" },
];
const METHODS: { value: FinancePaymentMethod; label: string }[] = [
  { value: "PIX", label: "PIX" },
  { value: "DEBIT_CARD", label: "Cartão de débito" },
  { value: "CREDIT_CARD", label: "Cartão de crédito" },
  { value: "CASH", label: "Dinheiro" },
  { value: "TRANSFER", label: "Transferência" },
  { value: "BOLETO", label: "Boleto" },
];

/** Valor do select que pede para CRIAR o insumo (item ainda não cadastrado). */
const NEW = "__new__";

type Row = {
  ignore: boolean;
  ingredientId: string;
  factor: string;
  accountCode: ReceiptAccountCode | "";
  qty: string;
  unit: string;
  total: string;
  /** Dados do insumo a criar (quando ingredientId === NEW). */
  newName: string;
  newBase: BaseUnit;
  newAccount: "3.01" | "3.02";
};

/** Unidade base provável pela unidade da compra: kg/g -> g, litro/ml -> ml, o resto -> unidades. */
function guessBase(unit: string): BaseUnit {
  return BASE_UNITS.find((b) => suggestFactor(unit, b) !== null) ?? "UN";
}
const titleCase = (s: string) => {
  const t = s.trim().toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
};

const brDate = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "data não lida");

export function ReceiptReview({
  draftId,
  merchantName,
  receiptDate,
  method,
  totalCents,
  items,
  ingredients,
}: {
  draftId: string;
  merchantName: string;
  receiptDate: string | null;
  method: "SEFAZ_QR" | "VISION_AI";
  totalCents: number;
  items: ReviewItem[];
  ingredients: ReviewIngredient[];
}) {
  const [pending, startTransition] = useTransition();
  const byId = new Map(ingredients.map((i) => [i.id, i]));
  const [rows, setRows] = useState<Row[]>(() =>
    items.map((it) => ({
      ignore: false,
      // Sem insumo parecido no cadastro: o padrão é CRIAR um novo com o nome da compra (o dono pode trocar).
      ingredientId: it.suggestion?.ingredientId ?? NEW,
      factor: it.suggestion?.factor != null ? String(it.suggestion.factor) : "",
      accountCode: "",
      newName: titleCase(it.name),
      newBase: guessBase(it.unit),
      newAccount: "3.01" as const,
      qty: String(it.qty).replace(".", ","),
      unit: it.unit,
      total: centsToReais(it.totalCents),
    })),
  );
  const [payment, setPayment] = useState<FinancePaymentMethod>("PIX");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<"APPROVED" | "REJECTED" | null>(null);
  const [created, setCreated] = useState(0);

  const update = (i: number, patch: Partial<Row>) => setRows((r) => r.map((row, k) => (k === i ? { ...row, ...patch } : row)));

  /** Mesma conversão do servidor, só para mostrar o resultado e travar o botão enquanto houver pendência. */
  function status(i: number): { ok: true; text: string } | { ok: false; text: string } {
    const row = rows[i];
    if (row.ignore) return { ok: true, text: "Ignorado" };
    const cents = reaisToCents(row.total);
    const qty = Number(row.qty.replace(",", "."));
    if (cents === null || cents <= 0) return { ok: false, text: "Informe o valor" };
    if (!Number.isFinite(qty) || qty <= 0) return { ok: false, text: "Informe a quantidade" };
    const isNew = row.ingredientId === NEW;
    const ing = byId.get(row.ingredientId);
    if (isNew && row.newName.trim().length < 2) return { ok: false, text: "Dê um nome ao novo insumo" };
    if (!ing && !isNew) return row.accountCode ? { ok: true, text: `Despesa ${row.accountCode} (sem estoque)` } : { ok: false, text: "Escolha o insumo ou a conta" };
    const base = isNew ? row.newBase : ing!.baseUnit;
    const factor = row.factor.trim() === "" ? null : Number(row.factor.replace(",", "."));
    const r = convertPurchaseQty({ qty, unit: row.unit, target: base, factor });
    if (r.ok) return { ok: true, text: `${isNew ? `Cria o insumo "${row.newName.trim()}" e entra` : "Entra"} ${r.baseQty.toLocaleString("pt-BR")} ${BASE_UNIT_LABELS[base]}` };
    return { ok: false, text: r.reason === "NEEDS_FACTOR" ? `Informe quantos ${BASE_UNIT_LABELS[base]} tem 1 ${row.unit}` : r.reason === "INCOMPATIBLE" ? `${row.unit} não converte para ${BASE_UNIT_LABELS[base]}: informe o fator` : "Valor inválido" };
  }

  const statuses = rows.map((_, i) => status(i));
  const kept = rows.filter((r) => !r.ignore);
  const allReady = statuses.every((s) => s.ok) && kept.length > 0;
  const sumCents = kept.reduce((s, r) => s + (reaisToCents(r.total) ?? 0), 0);

  function approve() {
    setError(null);
    startTransition(async () => {
      const result = await approveReceiptAction({
        draftId,
        paymentMethod: payment,
        lines: rows.map((r, index) => {
          const factor = r.factor.trim() === "" ? null : Number(r.factor.replace(",", "."));
          return {
            index,
            ignore: r.ignore,
            ingredientId: r.ignore || r.ingredientId === NEW ? null : r.ingredientId || null,
            newIngredient: !r.ignore && r.ingredientId === NEW ? { name: r.newName.trim(), baseUnit: r.newBase, accountCode: r.newAccount } : null,
            factor: factor !== null && Number.isFinite(factor) && factor > 0 ? factor : null,
            accountCode: r.ingredientId ? null : r.accountCode || null,
            qty: Number(r.qty.replace(",", ".")) || 1,
            unit: r.unit,
            totalCents: reaisToCents(r.total) ?? 0,
          };
        }),
      });
      if (!result.ok) return setError(result.error);
      setCreated(result.data.createdIngredients);
      setDone("APPROVED");
    });
  }

  function reject() {
    setError(null);
    startTransition(async () => {
      const result = await rejectReceiptAction(draftId);
      if (!result.ok) return setError(result.error);
      setDone("REJECTED");
    });
  }

  if (done) {
    return (
      <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-emerald-900">
        <p className="flex items-center gap-2 text-lg font-extrabold">
          <CheckCircle2 className="h-6 w-6" /> {done === "APPROVED" ? "Notinha lançada" : "Notinha descartada"}
        </p>
        <p className="text-sm">
          {done === "APPROVED" ? `Estoque, custo médio e DRE foram atualizados${created > 0 ? ` (${created} insumo${created > 1 ? "s" : ""} novo${created > 1 ? "s" : ""} cadastrado${created > 1 ? "s" : ""})` : ""}.` : "Nada foi lançado no estoque nem na DRE."}
        </p>
        <Link href="/admin/estoque" className="inline-flex h-11 items-center rounded-xl border border-emerald-300 px-5 text-sm font-semibold">
          Ver estoque
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-40 sm:pb-28">
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-extrabold">{merchantName || "Estabelecimento não identificado"}</h2>
          <p className="text-lg font-extrabold tabular-nums">{formatCents(totalCents)}</p>
        </div>
        <p className="text-sm text-slate-600">
          Compra de {brDate(receiptDate)} ·{" "}
          <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", method === "SEFAZ_QR" ? "bg-emerald-100 text-emerald-800" : "bg-sky-100 text-sky-800")}>
            {method === "SEFAZ_QR" ? "QR Code SEFAZ" : "Leitura por IA"}
          </span>
        </p>
        {method === "VISION_AI" ? <p className="mt-2 text-xs text-slate-500">A leitura por IA pode errar: confira nomes, quantidades e valores antes de aprovar.</p> : null}
        {!receiptDate ? <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">Data não lida: a compra entra na DRE com a data de hoje.</p> : null}
      </section>

      <ul className="space-y-3">
        {items.map((item, i) => {
          const row = rows[i];
          const ing = byId.get(row.ingredientId);
          const isNew = row.ingredientId === NEW;
          const stockBase = isNew ? row.newBase : ing?.baseUnit;
          const s = statuses[i];
          const auto = stockBase ? suggestFactor(row.unit, stockBase) : null;
          return (
            <li key={i} className={cn("space-y-3 rounded-2xl border bg-white p-4 shadow-sm", s.ok ? "border-slate-200/80" : "border-amber-300", row.ignore && "opacity-60")}>
              <div className="flex items-start justify-between gap-3">
                <p className="font-semibold leading-tight">{item.name}</p>
                <label className="flex shrink-0 items-center gap-2 text-xs font-semibold text-slate-600">
                  <input type="checkbox" className="h-5 w-5" checked={row.ignore} onChange={(e) => update(i, { ignore: e.target.checked })} />
                  Ignorar (pessoal)
                  <InfoTip>Marque para itens que vieram na mesma nota mas não são da loja (compras pessoais). Ficam fora do estoque e da DRE.</InfoTip>
                </label>
              </div>

              {!row.ignore ? (
                <>
                  <div className="grid grid-cols-3 gap-2">
                    <label className="text-xs font-semibold text-slate-500">
                      Qtd.
                      <Input className={inputCls} inputMode="decimal" value={row.qty} onChange={(e) => update(i, { qty: e.target.value })} aria-label={`Quantidade de ${item.name}`} />
                    </label>
                    <label className="text-xs font-semibold text-slate-500">
                      Unid.
                      <Input className={inputCls} value={row.unit} onChange={(e) => update(i, { unit: e.target.value.toUpperCase() })} aria-label={`Unidade de ${item.name}`} />
                    </label>
                    <label className="text-xs font-semibold text-slate-500">
                      Total (R$)
                      <Input className={inputCls} inputMode="decimal" value={row.total} onChange={(e) => update(i, { total: e.target.value })} aria-label={`Valor de ${item.name}`} />
                    </label>
                  </div>

                  <label className="block text-xs font-semibold text-slate-500">
                    <span className="flex items-center gap-1.5">Insumo <InfoTip>O ingrediente do seu estoque que esse item abastece. Se vincular, a compra dá entrada no estoque e recalcula o custo médio. Se não for estoque (ex.: gás, material de limpeza), deixe como despesa.</InfoTip></span> {item.suggestion ? <span className="font-normal text-emerald-700">· sugerido ({item.suggestion.source === "MAPPING" ? "compra anterior" : "pelo nome"})</span> : null}
                    <select className={selectCls} value={row.ingredientId} onChange={(e) => update(i, { ingredientId: e.target.value, accountCode: e.target.value ? "" : "3.01" })} aria-label={`Insumo para ${item.name}`}>
                      <option value={NEW}>+ Criar insumo novo</option>
                      <option value="">Não é estoque (lançar como despesa)</option>
                      {ingredients.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name} ({BASE_UNIT_LABELS[g.baseUnit]})
                        </option>
                      ))}
                    </select>
                  </label>

                  {isNew ? (
                    <div className="space-y-3 rounded-xl bg-amber-50/60 p-3">
                      <label className="block text-xs font-semibold text-slate-500">
                        <span className="flex items-center gap-1.5">Nome do novo insumo <InfoTip>O nome que vai aparecer no estoque e nas fichas técnicas. Edite para ficar do jeito que você quer (ex.: Queijo mussarela).</InfoTip></span>
                        <Input className={inputCls} value={row.newName} maxLength={80} onChange={(e) => update(i, { newName: e.target.value })} aria-label={`Nome do insumo para ${item.name}`} />
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="block text-xs font-semibold text-slate-500">
                          <span className="flex items-center gap-1.5">Unidade do estoque <InfoTip>Em que unidade o saldo é guardado: gramas para o que se pesa, ml para líquidos, unidades para o que se conta.</InfoTip></span>
                          <select className={selectCls} value={row.newBase} onChange={(e) => update(i, { newBase: e.target.value as BaseUnit })} aria-label={`Unidade do estoque de ${item.name}`}>
                            {BASE_UNITS.map((b) => (
                              <option key={b} value={b}>{b === "G" ? "Gramas (g)" : b === "ML" ? "Mililitros (ml)" : "Unidades (un)"}</option>
                            ))}
                          </select>
                        </label>
                        <label className="block text-xs font-semibold text-slate-500">
                          <span className="flex items-center gap-1.5">Tipo <InfoTip>Decide a conta da DRE: ingredientes e bebidas vão para 3.01; embalagens e descartáveis para 3.02.</InfoTip></span>
                          <select className={selectCls} value={row.newAccount} onChange={(e) => update(i, { newAccount: e.target.value as "3.01" | "3.02" })} aria-label={`Tipo de ${item.name}`}>
                            <option value="3.01">Ingrediente / bebida (3.01)</option>
                            <option value="3.02">Embalagem (3.02)</option>
                          </select>
                        </label>
                      </div>
                      {auto === null ? (
                        <label className="block text-xs font-semibold text-slate-500">
                          <span className="flex items-center gap-1.5">1 {row.unit} = quantos {BASE_UNIT_LABELS[row.newBase]}? <InfoTip>Só para embalagens (caixa, pacote, fardo). Ex.: uma caixa com 12 latas = 12 un.</InfoTip></span>
                          <Input className={inputCls} inputMode="decimal" value={row.factor} onChange={(e) => update(i, { factor: e.target.value })} aria-label={`Fator de ${item.name}`} />
                        </label>
                      ) : null}
                    </div>
                  ) : ing ? (
                    auto === null ? (
                      <label className="block text-xs font-semibold text-slate-500">
                        <span className="flex items-center gap-1.5">1 {row.unit} = quantos {BASE_UNIT_LABELS[ing.baseUnit]}? <InfoTip>Só para embalagens (caixa, pacote, fardo). Ex.: uma caixa com 12 latas = 12 un; um pacote de 500 g = 500 g.</InfoTip></span>
                        <Input className={inputCls} inputMode="decimal" value={row.factor} onChange={(e) => update(i, { factor: e.target.value })} aria-label={`Fator de ${item.name}`} />
                      </label>
                    ) : null
                  ) : (
                    <label className="block text-xs font-semibold text-slate-500">
                      <span className="flex items-center gap-1.5">Conta da despesa <InfoTip>Onde esse gasto aparece na DRE: 3.01 ingredientes e bebidas, 3.02 embalagens e descartáveis, 5.06 outras despesas.</InfoTip></span>
                      <select className={selectCls} value={row.accountCode} onChange={(e) => update(i, { accountCode: e.target.value as ReceiptAccountCode })} aria-label={`Conta de ${item.name}`}>
                        {ACCOUNTS.map((a) => (
                          <option key={a.code} value={a.code}>
                            {a.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </>
              ) : null}

              <p className={cn("text-xs font-semibold", s.ok ? "text-emerald-700" : "text-amber-700")}>{s.text}</p>
            </li>
          );
        })}
      </ul>

      <label className="block rounded-2xl border border-slate-200/80 bg-white p-4 text-sm font-semibold text-slate-700 shadow-sm">
        <span className="flex items-center gap-1.5">Como foi pago? <InfoTip>Define a forma de pagamento do lançamento na DRE (a compra entra como já paga na data da nota).</InfoTip></span>
        <select className={cn(selectCls, "mt-1")} value={payment} onChange={(e) => setPayment(e.target.value as FinancePaymentMethod)}>
          {METHODS.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
      </label>

      {error ? (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {error}
        </p>
      ) : null}

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 p-3 backdrop-blur">
        <div className="mx-auto flex max-w-3xl flex-col gap-2 pb-[env(safe-area-inset-bottom)] sm:flex-row sm:items-center">
          <div className="flex min-w-0 items-baseline justify-between gap-2 text-sm sm:flex-1 sm:flex-col sm:items-start sm:justify-center sm:gap-0">
            <p className="font-extrabold tabular-nums">Total: {formatCents(sumCents)}</p>
            {sumCents !== totalCents ? <p className="truncate text-[11px] text-slate-500">Nota: {formatCents(totalCents)}</p> : null}
          </div>
          <div className="grid grid-cols-[auto_1fr] gap-2 sm:flex">
            <Button type="button" variant="outline" className="whitespace-nowrap" disabled={pending} onClick={reject}>
              Descartar
            </Button>
            <Button type="button" className="whitespace-nowrap" disabled={pending || !allReady} onClick={approve}>
              {pending ? "Lançando…" : "Aprovar e Lançar na DRE"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
