"use client";

import { Pause, Pencil, Play, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { deleteCoupon, saveCoupon, setCouponActive, type AdminCoupon } from "@/actions/admin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ORIGIN_LABELS,
  personalCouponOrigin,
  personalCouponStatus,
  type PersonalCouponOrigin,
  type PersonalCouponStatus,
} from "@/core/coupons/origin";
import { formatMinute, formatWeekdays, WEEKDAY_LABELS } from "@/core/coupons/rules";
import { cn, formatCents } from "@/lib/utils";

import { FormField } from "./form-field";
import { centsToReais, reaisToCents } from "./money";
import { useRunAction } from "./use-run-action";

export type CouponProduct = { id: string; name: string };

function discountLabel(c: AdminCoupon) {
  const parts: string[] = [];
  if (c.freeProductId) parts.push(`Brinde: ${c.freeProductName ?? "item"}`);
  else if (c.value > 0) parts.push(c.type === "PERCENT" ? `${c.value}% off` : `${formatCents(c.value)} off`);
  if (c.freeShipping) parts.push("Frete grátis");
  return parts.join(" + ") || "—";
}

/** Regras do cupom em texto curto, para a linha da lista. */
function rulesSummary(c: AdminCoupon): string[] {
  const rules: string[] = [];
  if (c.expiresAt) rules.push(`Até ${new Date(c.expiresAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}`);
  if (c.firstOrderOnly) rules.push("Só 1º pedido");
  if (c.maxUsesPerCustomer) rules.push(`${c.maxUsesPerCustomer}x por cliente`);
  if (c.validWeekdays && c.validWeekdays.length > 0) rules.push(formatWeekdays(c.validWeekdays));
  if (c.validFromMinute != null && c.validToMinute != null) {
    rules.push(`${formatMinute(c.validFromMinute)}–${formatMinute(c.validToMinute)}`);
  }
  return rules;
}

const expired = (c: AdminCoupon) => !!c.expiresAt && new Date(c.expiresAt).getTime() <= Date.now();

function CouponRow({ coupon, onEdit }: { coupon: AdminCoupon; onEdit: () => void }) {
  const { run, isPending, error } = useRunAction();
  const exhausted = coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses;

  return (
    <li className="space-y-1 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2">
            <span className="rounded-md border border-dashed border-slate-300 bg-slate-50 px-2 py-0.5 font-mono text-sm font-bold">
              {coupon.code}
            </span>
            <span className="font-semibold text-emerald-700">{discountLabel(coupon)}</span>
          </p>
          <p className="mt-1 text-xs text-muted">
            {coupon.minOrderCents > 0 ? `Pedido mín. ${formatCents(coupon.minOrderCents)}` : "Sem pedido mínimo"} •{" "}
            {coupon.usedCount}
            {coupon.maxUses !== null ? `/${coupon.maxUses}` : ""} uso(s)
            {exhausted ? " • esgotado" : ""}
            {expired(coupon) ? " • expirado" : ""}
          </p>
          {rulesSummary(coupon).length > 0 ? (
            <p className="mt-1 flex flex-wrap gap-1.5">
              {rulesSummary(coupon).map((r) => (
                <span key={r} className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                  {r}
                </span>
              ))}
            </p>
          ) : null}
        </div>
        <span
          className={cn(
            "rounded-full px-2.5 py-0.5 text-xs font-semibold",
            coupon.isActive ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700",
          )}
        >
          {coupon.isActive ? "Ativo" : "Pausado"}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={isPending}
          onClick={() => run(() => setCouponActive({ id: coupon.id, isActive: !coupon.isActive }))}
        >
          {coupon.isActive ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          {coupon.isActive ? "Pausar" : "Ativar"}
        </Button>
        {coupon.personal ? null : (
          <Button variant="outline" size="sm" disabled={isPending} onClick={onEdit} aria-label={`Editar cupom ${coupon.code}`}>
            <Pencil className="h-4 w-4" />
            Editar
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon"
          className="h-9 w-9 text-rose-600"
          aria-label={`Excluir cupom ${coupon.code}`}
          disabled={isPending}
          onClick={() => {
            if (confirm(`Excluir o cupom ${coupon.code}?`)) run(() => deleteCoupon({ id: coupon.id }));
          }}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
      {error ? <p className="text-xs text-red-600">{error}</p> : null}
    </li>
  );
}

const toMinute = (hhmm: string): number | null => {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

const toHHMM = (minute: number | null): string =>
  minute == null ? "" : `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

/** Cria um cupom novo ou, com `coupon`, edita um existente (o contador de usos e o estado ativo são preservados). */
function CouponForm({ onDone, products, coupon }: { onDone: () => void; products: CouponProduct[]; coupon?: AdminCoupon }) {
  const { run, isPending, error, setError } = useRunAction();
  const [code, setCode] = useState(coupon?.code ?? "");
  const [type, setType] = useState<"PERCENT" | "FIXED">(coupon?.type ?? "PERCENT");
  const [value, setValue] = useState(
    !coupon || coupon.value === 0 ? "" : coupon.type === "PERCENT" ? String(coupon.value) : centsToReais(coupon.value),
  );
  const [minOrder, setMinOrder] = useState(coupon && coupon.minOrderCents > 0 ? centsToReais(coupon.minOrderCents) : "");
  const [maxUses, setMaxUses] = useState(coupon?.maxUses != null ? String(coupon.maxUses) : "");
  const [expiresOn, setExpiresOn] = useState(
    coupon?.expiresAt ? new Date(coupon.expiresAt).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }) : "",
  );
  const [firstOrderOnly, setFirstOrderOnly] = useState(coupon?.firstOrderOnly ?? false);
  const [perCustomer, setPerCustomer] = useState(coupon?.maxUsesPerCustomer != null ? String(coupon.maxUsesPerCustomer) : "");
  const [weekdays, setWeekdays] = useState<number[]>(coupon?.validWeekdays ?? []);
  const [fromTime, setFromTime] = useState(toHHMM(coupon?.validFromMinute ?? null));
  const [toTime, setToTime] = useState(toHHMM(coupon?.validToMinute ?? null));
  const [freeShipping, setFreeShipping] = useState(coupon?.freeShipping ?? false);
  const [giftId, setGiftId] = useState(coupon?.freeProductId ?? "");

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const noMoney = !!giftId || (freeShipping && !value.trim());
    const numeric = noMoney ? 0 : type === "PERCENT" ? Number(value.replace(",", ".")) : reaisToCents(value);
    if (numeric === null || !Number.isFinite(numeric) || (!noMoney && numeric <= 0)) {
      setError("Informe um desconto válido (ou escolha frete grátis / brinde).");
      return;
    }
    const limitPerCustomer = perCustomer.trim() ? Number(perCustomer) : null;
    if (limitPerCustomer !== null && (!Number.isInteger(limitPerCustomer) || limitPerCustomer < 1)) {
      setError("Limite por cliente inválido.");
      return;
    }
    const from = fromTime ? toMinute(fromTime) : null;
    const to = toTime ? toMinute(toTime) : null;
    if ((fromTime || toTime) && (from === null || to === null)) {
      setError("Informe o horário inicial e o final.");
      return;
    }
    // Validade até o fim do dia escolhido, no horário de Brasília (UTC-3).
    const expiresAt = expiresOn ? new Date(`${expiresOn}T23:59:59-03:00`).toISOString() : null;
    const minOrderCents = minOrder.trim() ? reaisToCents(minOrder) : 0;
    if (minOrderCents === null) {
      setError("Pedido mínimo inválido (ex: 40,00).");
      return;
    }
    const uses = maxUses.trim() ? Number(maxUses) : null;
    if (uses !== null && (!Number.isInteger(uses) || uses < 1)) {
      setError("Limite de usos inválido.");
      return;
    }
    run(
      () =>
        saveCoupon({
          ...(coupon ? { id: coupon.id } : {}),
          code,
          type,
          value: type === "PERCENT" ? Math.round(numeric) : numeric,
          minOrderCents,
          maxUses: uses,
          isActive: coupon?.isActive ?? true,
          expiresAt,
          firstOrderOnly,
          maxUsesPerCustomer: limitPerCustomer,
          validWeekdays: weekdays,
          validFromMinute: from,
          validToMinute: to,
          freeShipping,
          freeProductId: giftId || null,
        }),
      onDone,
    );
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="grid items-start gap-3 sm:grid-cols-2">
        <FormField label="Código">
          <Input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="BEMVINDO10"
            maxLength={20}
            required
          />
        </FormField>
        <FormField label="Tipo de desconto">
          <div className="flex rounded-xl border border-slate-200 bg-white p-1">
            {(["PERCENT", "FIXED"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                aria-pressed={type === t}
                className={cn(
                  "flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition",
                  type === t ? "bg-brand text-black" : "text-muted",
                )}
              >
                {t === "PERCENT" ? "Percentual (%)" : "Valor fixo (R$)"}
              </button>
            ))}
          </div>
        </FormField>
        <FormField
          label="Desconto"
          suffix={type === "PERCENT" ? "%" : undefined}
          prefix={type === "FIXED" ? "R$" : undefined}
          hint={giftId || freeShipping ? "Opcional: deixe vazio para só dar o brinde / frete grátis." : undefined}
        >
          <Input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            inputMode="decimal"
            required={!giftId && !freeShipping}
            disabled={!!giftId}
          />
        </FormField>
        <FormField label="Pedido mínimo" prefix="R$">
          <Input value={minOrder} onChange={(e) => setMinOrder(e.target.value)} inputMode="decimal" placeholder="0,00" />
        </FormField>
        <FormField label="Limite total de usos" hint="Vazio = ilimitado.">
          <Input value={maxUses} onChange={(e) => setMaxUses(e.target.value)} inputMode="numeric" placeholder="Ilimitado" />
        </FormField>
        <FormField label="Limite por cliente" hint="Vazio = sem limite por cliente.">
          <Input value={perCustomer} onChange={(e) => setPerCustomer(e.target.value)} inputMode="numeric" placeholder="Sem limite" />
        </FormField>
        <FormField label="Válido até" hint="Vazio = não expira. Vale até o fim do dia.">
          <Input type="date" value={expiresOn} onChange={(e) => setExpiresOn(e.target.value)} />
        </FormField>
        <FormField label="Brinde (item grátis)" hint="Desconta 1 unidade do produto, que precisa estar no pedido.">
          <select
            value={giftId}
            onChange={(e) => setGiftId(e.target.value)}
            className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="">Nenhum</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="Horário (opcional)" hint="Das … às …, horário de Brasília.">
          <div className="flex items-center gap-2">
            <Input type="time" value={fromTime} onChange={(e) => setFromTime(e.target.value)} />
            <span className="text-sm text-slate-500">às</span>
            <Input type="time" value={toTime} onChange={(e) => setToTime(e.target.value)} />
          </div>
        </FormField>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium text-slate-700">Dias da semana <span className="font-normal text-slate-500">(nenhum marcado = todos)</span></p>
        <div className="flex flex-wrap gap-1.5">
          {WEEKDAY_LABELS.map((label, day) => {
            const on = weekdays.includes(day);
            return (
              <button
                key={label}
                type="button"
                aria-pressed={on}
                onClick={() => setWeekdays((prev) => (on ? prev.filter((d) => d !== day) : [...prev, day]))}
                className={cn(
                  "rounded-lg border px-3 py-1.5 text-sm font-semibold capitalize transition",
                  on ? "border-brand bg-brand text-black" : "border-slate-200 bg-white text-slate-600",
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={firstOrderOnly} onChange={(e) => setFirstOrderOnly(e.target.checked)} className="h-4 w-4" />
          Só no primeiro pedido do cliente
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={freeShipping} onChange={(e) => setFreeShipping(e.target.checked)} className="h-4 w-4" />
          Frete grátis
        </label>
      </div>
      {error ? <p className="text-xs text-red-600">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onDone}>
          Cancelar
        </Button>
        <Button type="submit" size="sm" disabled={isPending}>
          {coupon ? "Salvar alterações" : "Criar cupom"}
        </Button>
      </div>
    </form>
  );
}

const STATUS_LABELS: Record<PersonalCouponStatus, string> = {
  AVAILABLE: "Disponível",
  USED: "Usado",
  EXPIRED: "Expirado",
  PAUSED: "Pausado",
};
const STATUS_STYLES: Record<PersonalCouponStatus, string> = {
  AVAILABLE: "bg-emerald-50 text-emerald-700",
  USED: "bg-slate-100 text-slate-600",
  EXPIRED: "bg-amber-50 text-amber-700",
  PAUSED: "bg-rose-50 text-rose-700",
};

/** Cupom pessoal (gerado pelo sistema para um cliente): só consulta, pausa e limpeza; não se edita nem se divulga. */
function PersonalCouponRow({ coupon }: { coupon: AdminCoupon }) {
  const { run, isPending, error } = useRunAction();
  const status = personalCouponStatus(coupon);
  const origin = personalCouponOrigin(coupon.code);
  const canToggle = status === "AVAILABLE" || status === "PAUSED";

  return (
    <li className="space-y-1 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2">
            <span className="rounded-md border border-dashed border-slate-300 bg-slate-50 px-2 py-0.5 font-mono text-sm font-bold">
              {coupon.code}
            </span>
            <span className="font-semibold text-emerald-700">{discountLabel(coupon)}</span>
            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">{ORIGIN_LABELS[origin]}</span>
          </p>
          <p className="mt-1 text-xs text-muted">
            {coupon.customerName ?? "Cliente"}
            {coupon.customerPhone ? ` (${coupon.customerPhone})` : ""} •{" "}
            {coupon.minOrderCents > 0 ? `Pedido mín. ${formatCents(coupon.minOrderCents)}` : "Sem pedido mínimo"} • criado em{" "}
            {new Date(coupon.createdAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}
            {coupon.expiresAt
              ? ` • vale até ${new Date(coupon.expiresAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}`
              : ""}
          </p>
        </div>
        <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", STATUS_STYLES[status])}>{STATUS_LABELS[status]}</span>
        {canToggle ? (
          <Button
            variant="outline"
            size="sm"
            disabled={isPending}
            onClick={() => run(() => setCouponActive({ id: coupon.id, isActive: status === "PAUSED" }))}
          >
            {status === "PAUSED" ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
            {status === "PAUSED" ? "Ativar" : "Pausar"}
          </Button>
        ) : null}
        <Button
          variant="ghost"
          size="icon"
          className="h-9 w-9 text-rose-600"
          aria-label={`Excluir cupom ${coupon.code}`}
          disabled={isPending}
          onClick={() => {
            if (confirm(`Excluir o cupom ${coupon.code}? O histórico de pedidos que o usaram é mantido.`)) {
              run(() => deleteCoupon({ id: coupon.id }));
            }
          }}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
      {error ? <p className="text-xs text-red-600">{error}</p> : null}
    </li>
  );
}

function PersonalCoupons({ coupons }: { coupons: AdminCoupon[] }) {
  const [origin, setOrigin] = useState<PersonalCouponOrigin | "ALL">("ALL");
  const [onlyAvailable, setOnlyAvailable] = useState(true);
  const [query, setQuery] = useState("");

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return coupons.filter((c) => {
      if (origin !== "ALL" && personalCouponOrigin(c.code) !== origin) return false;
      if (onlyAvailable && personalCouponStatus(c) !== "AVAILABLE") return false;
      return !q || c.code.toLowerCase().includes(q) || (c.customerName ?? "").toLowerCase().includes(q);
    });
  }, [coupons, origin, onlyAvailable, query]);

  const origins: (PersonalCouponOrigin | "ALL")[] = ["ALL", "CAMPAIGN", "CART", "MILES"];

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted">
        Cupons que o sistema gera para um cliente só (resgate, carrinho abandonado e milhas). Eles entram sozinhos no pedido do cliente e não servem para divulgar.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {origins.map((o) => (
          <button
            key={o}
            type="button"
            aria-pressed={origin === o}
            onClick={() => setOrigin(o)}
            className={cn(
              "rounded-lg border px-3 py-1.5 text-sm font-semibold transition",
              origin === o ? "border-brand bg-brand text-black" : "border-slate-200 bg-white text-slate-600",
            )}
          >
            {o === "ALL" ? "Todos" : ORIGIN_LABELS[o]}
          </button>
        ))}
        <label className="ml-auto flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={onlyAvailable} onChange={(e) => setOnlyAvailable(e.target.checked)} className="h-4 w-4" />
          Só disponíveis
        </label>
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar por código ou nome do cliente" className="pl-9" />
      </div>
      {visible.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">
          {coupons.length === 0 ? "Nenhum cupom pessoal gerado ainda." : "Nenhum cupom com esses filtros."}
        </p>
      ) : (
        <ul className="divide-y divide-slate-200">
          {visible.map((c) => (
            <PersonalCouponRow key={c.id} coupon={c} />
          ))}
        </ul>
      )}
    </div>
  );
}

export function CouponsManager({
  coupons,
  products,
  creating,
  onCreatingChange,
}: {
  coupons: AdminCoupon[];
  /** Produtos do cardápio, para escolher o brinde. */
  products: CouponProduct[];
  /** O botão "+ Novo Cupom" fica no cabeçalho da tela; aqui só se exibe o formulário. */
  creating: boolean;
  onCreatingChange: (creating: boolean) => void;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [view, setView] = useState<"promo" | "personal">("promo");
  const promo = useMemo(() => coupons.filter((c) => !c.personal), [coupons]);
  const personal = useMemo(() => coupons.filter((c) => c.personal), [coupons]);
  // O botão "+ Novo Cupom" do cabeçalho abre o formulário dos promocionais.
  useEffect(() => {
    if (creating) setView("promo");
  }, [creating]);

  const tabs = [
    { id: "promo" as const, label: `Promocionais (${promo.length})` },
    { id: "personal" as const, label: `Pessoais (${personal.length})` },
  ];

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-extrabold">{view === "promo" ? "Cupons promocionais" : "Cupons pessoais"}</h2>
        <div role="tablist" aria-label="Tipo de cupom" className="flex rounded-xl border border-slate-200 bg-slate-50 p-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={view === t.id}
              onClick={() => {
                setView(t.id);
                setEditingId(null);
              }}
              className={cn(
                "rounded-lg px-3 py-1.5 text-sm font-semibold transition",
                view === t.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      {view === "personal" ? <PersonalCoupons coupons={personal} /> : null}
      {view === "promo" && creating ? <CouponForm products={products} onDone={() => onCreatingChange(false)} /> : null}
      {view === "personal" ? null : promo.length === 0 && !creating ? (
        <p className="py-8 text-center text-sm text-muted">Nenhum cupom criado ainda.</p>
      ) : (
        <ul className="divide-y divide-slate-200">
          {promo.map((coupon) =>
            editingId === coupon.id ? (
              <li key={coupon.id} className="py-3">
                <CouponForm coupon={coupon} products={products} onDone={() => setEditingId(null)} />
              </li>
            ) : (
              <CouponRow
                key={coupon.id}
                coupon={coupon}
                onEdit={() => {
                  onCreatingChange(false);
                  setEditingId(coupon.id);
                }}
              />
            ),
          )}
        </ul>
      )}
    </section>
  );
}
