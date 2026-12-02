"use client";

import { Gift, Loader2, Plus, Target, Trash2 } from "lucide-react";
import { useCallback, useState, type ChangeEvent } from "react";

import {
  deleteMilesMission,
  deleteMilesReward,
  saveMilesMission,
  saveMilesReward,
  saveMilesSettings,
  type AdminMiles,
} from "@/actions/admin";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { formatCents } from "@/lib/utils";

import type { LoyaltyIcon } from "@/core/loyalty/program";
import { tierLabelsFor } from "@/core/miles/tier-labels";

import { FormField } from "./form-field";
import { loyaltyIconComponent } from "./loyalty-icon";
import { centsToReais, reaisToCents } from "./money";
import { PageHeader } from "./page-header";
import { TabBar } from "./tab-bar";
import { isFormDirty, StickySaveBar } from "./sticky-save-bar";
import { Toast, type ToastState } from "./toast";
import { useRunAction } from "./use-run-action";

const inputCls = "border-slate-300 bg-white text-slate-900";
const toInt = (value: string): number | null => {
  const n = Number(value.trim());
  return Number.isInteger(n) ? n : null;
};

function Stat({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-2xl font-extrabold text-slate-900">{value.toLocaleString("pt-BR")}</p>
      <p className="text-sm font-semibold text-slate-700">{label}</p>
      {hint ? <p className="text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}

type RewardDraft = {
  id: string | null;
  name: string;
  milesCost: string;
  discount: string;
  minOrder: string;
  freeProductId: string;
  isActive: boolean;
};

const emptyDraft = (): RewardDraft => ({ id: null, name: "", milesCost: "", discount: "", minOrder: "0,00", freeProductId: "", isActive: true });

type MissionDraft = {
  id: string | null;
  name: string;
  period: "WEEK" | "MONTH";
  target: string;
  minOrder: string;
  bonus: string;
  isActive: boolean;
};

const emptyMission = (): MissionDraft => ({ id: null, name: "", period: "MONTH", target: "3", minOrder: "0,00", bonus: "", isActive: true });

type SettingsSnapshot = {
  enabled: boolean;
  freeShip: boolean;
  perReal: string;
  validity: string;
  couponDays: string;
  welcome: string;
  cashPerReal: string;
  cashMin: string;
  cashCap: string;
  redeemMin: string;
  rolling: string;
  tierWindow: string;
  execOrders: string;
  execPct: string;
  firstOrders: string;
  firstPct: string;
  benefit: string;
  benefitMin: string;
};
type TextKey = Exclude<keyof SettingsSnapshot, "enabled" | "freeShip">;

function settingsSnapshot(config: AdminMiles["config"]): SettingsSnapshot {
  return {
    enabled: config.enabled,
    freeShip: config.firstClassFreeShipping,
    perReal: String(config.milesPerReal),
    validity: String(config.validityMonths),
    couponDays: String(config.rewardCouponValidDays),
    welcome: String(config.welcomeBonusMiles),
    cashPerReal: String(config.cashbackMilesPerReal),
    cashMin: String(config.cashbackMinMiles),
    cashCap: String(config.cashbackCapPercent),
    redeemMin: centsToReais(config.redeemMinOrderCents),
    rolling: String(config.rollingValidityDays),
    tierWindow: String(config.tierWindowDays),
    execOrders: String(config.executiveMinOrders),
    execPct: String(config.executiveMultiplierPct),
    firstOrders: String(config.firstClassMinOrders),
    firstPct: String(config.firstClassMultiplierPct),
    benefit: centsToReais(config.tierBenefitCents),
    benefitMin: centsToReais(config.tierBenefitMinOrderCents),
  };
}

const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** `unit`: unidade do programa definida pela plataforma (ex.: "milhas", "pontos"). */
export function MilesManager({ data, unit = "milhas", icon = "plane" }: { data: AdminMiles; unit?: string; icon?: LoyaltyIcon }) {
  const ProgramIcon = loyaltyIconComponent(icon);
  /* Concordância dos textos: "as milhas ganhas" (feminino) x "os pontos ganhos". Com "milhas" o texto é o de sempre. */
  const fem = unit.trim().toLowerCase() === "milhas";
  const art = fem ? "as" : "os";
  const dart = fem ? "das" : "dos";
  /* Níveis: tema de viagem só no programa de milhas; os demais usam Básico, Prata e Ouro. */
  const tiers = tierLabelsFor(unit);
  const { config, stats, dashboard } = data;
  const [tab, setTab] = useState<"performance" | "rules">("performance");
  const settingsAction = useRunAction();
  const rewardAction = useRunAction();
  const missionAction = useRunAction();
  const [mission, setMission] = useState<MissionDraft | null>(null);
  const maxDay = Math.max(1, ...dashboard.spendByDay.map((d) => d.cents));

  function saveMission() {
    if (!mission) return;
    const targetOrders = toInt(mission.target);
    const bonusMiles = toInt(mission.bonus);
    const minOrderCents = reaisToCents(mission.minOrder);
    if (targetOrders === null || bonusMiles === null || minOrderCents === null) {
      missionAction.setError("Confira a meta, o bônus e o valor mínimo.");
      return;
    }
    missionAction.run(
      () =>
        saveMilesMission({
          id: mission.id,
          name: mission.name,
          period: mission.period,
          targetOrders,
          minOrderCents,
          bonusMiles,
          isActive: mission.isActive,
        }),
      () => {
        setMission(null);
        setToast({ kind: "success", message: "Missão salva." });
      },
    );
  }
  const [toast, setToast] = useState<ToastState>(null);
  const dismiss = useCallback(() => setToast(null), []);

  const saved = settingsSnapshot(config);
  const [form, setForm] = useState<SettingsSnapshot>(saved);
  const text = (key: TextKey) => ({
    value: form[key],
    onChange: (e: ChangeEvent<HTMLInputElement>) => setForm((prev) => ({ ...prev, [key]: e.target.value })),
  });
  const isDirty = isFormDirty(form, saved);

  function discard() {
    settingsAction.setError(null);
    setForm(saved);
  }
  const [draft, setDraft] = useState<RewardDraft | null>(null);

  function saveSettings() {
    const milesPerReal = toInt(form.perReal);
    const validityMonths = toInt(form.validity);
    const rewardCouponValidDays = toInt(form.couponDays);
    const welcomeBonusMiles = toInt(form.welcome);
    const cashbackMilesPerReal = toInt(form.cashPerReal);
    const cashbackMinMiles = toInt(form.cashMin);
    const cashbackCapPercent = toInt(form.cashCap);
    const redeemMinOrderCents = reaisToCents(form.redeemMin);
    const rollingValidityDays = toInt(form.rolling);
    const tierWindowDays = toInt(form.tierWindow);
    const executiveMinOrders = toInt(form.execOrders);
    const executiveMultiplierPct = toInt(form.execPct);
    const firstClassMinOrders = toInt(form.firstOrders);
    const firstClassMultiplierPct = toInt(form.firstPct);
    const tierBenefitCents = reaisToCents(form.benefit);
    const tierBenefitMinOrderCents = reaisToCents(form.benefitMin);
    if (
      milesPerReal === null ||
      validityMonths === null ||
      rewardCouponValidDays === null ||
      welcomeBonusMiles === null ||
      cashbackMilesPerReal === null ||
      cashbackMinMiles === null ||
      cashbackCapPercent === null ||
      redeemMinOrderCents === null ||
      rollingValidityDays === null ||
      tierWindowDays === null ||
      executiveMinOrders === null ||
      executiveMultiplierPct === null ||
      firstClassMinOrders === null ||
      firstClassMultiplierPct === null ||
      tierBenefitCents === null ||
      tierBenefitMinOrderCents === null
    ) {
      settingsAction.setError("Confira os campos: use apenas números inteiros (valores em R$ com vírgula).");
      return;
    }
    settingsAction.run(
      () =>
        saveMilesSettings({
          enabled: form.enabled,
          milesPerReal,
          validityMonths,
          rewardCouponValidDays,
          welcomeBonusMiles,
          cashbackMilesPerReal,
          cashbackMinMiles,
          cashbackCapPercent,
          redeemMinOrderCents,
          rollingValidityDays,
          tierWindowDays,
          executiveMinOrders,
          executiveMultiplierPct,
          firstClassMinOrders,
          firstClassMultiplierPct,
          tierBenefitCents,
          tierBenefitMinOrderCents,
          firstClassFreeShipping: form.freeShip,
        }),
      () => setToast({ kind: "success", message: `Programa de ${unit} salvo.` }),
    );
  }

  function saveReward() {
    if (!draft) return;
    const milesCost = toInt(draft.milesCost);
    const discountCents = draft.freeProductId ? 0 : reaisToCents(draft.discount);
    const minOrderCents = reaisToCents(draft.minOrder);
    if (milesCost === null || discountCents === null || minOrderCents === null) {
      rewardAction.setError(`Confira o custo em ${unit} e os valores em R$.`);
      return;
    }
    rewardAction.run(
      () =>
        saveMilesReward({
          id: draft.id,
          name: draft.name,
          milesCost,
          discountCents,
          minOrderCents,
          freeProductId: draft.freeProductId || null,
          isActive: draft.isActive,
        }),
      () => {
        setDraft(null);
        setToast({ kind: "success", message: "Recompensa salva." });
      },
    );
  }

  const previewReal = toInt(form.perReal);

  return (
    <div className="space-y-6 pb-24">
      <Toast toast={toast} onDismiss={dismiss} />
      <PageHeader
        title={`Programa de ${unit}`}
        description={`O cliente ganha ${unit} a cada pedido pago e troca por cupons de desconto. Ele fica desligado até você ativar.`}
        tabs={
          <TabBar
            label={`Seções do programa de ${unit}`}
            value={tab}
            onChange={setTab}
            tabs={[
              { id: "performance", label: "Desempenho & Clientes" },
              { id: "rules", label: "Regras & Níveis" },
            ]}
          />
        }
      />

      <div role="tabpanel" hidden={tab !== "performance"} className="space-y-6">
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={`${cap(unit)} ${fem ? "emitidas" : "emitidos"}`} value={stats.issued30d} hint="últimos 30 dias" />
        <Stat label={`${cap(unit)} ${fem ? "resgatadas" : "resgatados"}`} value={stats.redeemed30d} hint="últimos 30 dias" />
        <Stat label="Resgates" value={stats.couponsRedeemed30d} hint="cupons gerados em 30 dias" />
        <Stat label={`Clientes com ${unit}`} value={stats.customersWithMiles} />
      </section>

      <section className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <h2 className="font-bold text-slate-900">Resultados (30 dias)</h2>
        <div className="grid grid-cols-3 gap-3 text-center">
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-xl font-extrabold text-slate-900">{dashboard.activeCustomers30d}</p>
            <p className="text-xs text-slate-500">clientes ativos</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-xl font-extrabold text-slate-900">{dashboard.recurringCustomers30d}</p>
            <p className="text-xs text-slate-500">pediram 2+ vezes</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-xl font-extrabold text-slate-900">{formatCents(dashboard.recurringRevenueCents30d)}</p>
            <p className="text-xs text-slate-500">gasto dos recorrentes</p>
          </div>
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Valor vendido nos últimos 7 dias</p>
          <div className="flex h-32 items-end gap-2">
            {dashboard.spendByDay.map((d) => (
              <div key={d.label} className="flex flex-1 flex-col items-center justify-end gap-1">
                <div className="w-full rounded-t bg-[#FF5A1F]" style={{ height: `${Math.round((d.cents / maxDay) * 100)}%`, minHeight: d.cents > 0 ? 4 : 0 }} title={formatCents(d.cents)} />
                <span className="text-[10px] text-slate-500">{d.label}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <h2 className="font-bold text-slate-900">Ranking: quem mais compra</h2>
        {dashboard.top.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">Ainda não há clientes no período.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-slate-500">
                <tr>
                  <th className="w-10 py-2 pr-3">#</th>
                  <th className="py-2 pr-3">Cliente</th>
                  <th className="py-2 pr-3 text-right">Pedidos</th>
                  <th className="py-2 text-right">Gasto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dashboard.top.map((c, i) => (
                  <tr key={`${c.name}-${i}`}>
                    <td className="py-2 pr-3 text-slate-400">{i + 1}</td>
                    <td className="py-2 pr-3 font-semibold text-slate-900">{c.name}</td>
                    <td className="py-2 pr-3 text-right">{c.orders}</td>
                    <td className="py-2 text-right">{formatCents(c.spendCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      </div>

      <div role="tabpanel" hidden={tab !== "rules"} className="space-y-6">
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <ProgramIcon className="h-4 w-4 text-slate-400" /> Programa ativo
            </p>
            <p className="text-xs text-slate-500">
              Desligado = ninguém ganha {unit}. Os pedidos feitos enquanto estava desligado não rendem {unit} depois.
            </p>
          </div>
          <Switch
            aria-label={`Ligar programa de ${unit}`}
            checked={form.enabled}
            onCheckedChange={(checked) => setForm((prev) => ({ ...prev, enabled: checked }))}
          />
        </div>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-2 xl:grid-cols-3">
        <section className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <h2 className="font-bold text-slate-900">Acúmulo e validade</h2>
          <div className="grid items-start gap-4">
            <FormField label={`${cap(unit)} por real`} suffix={unit} hint="Para cada R$ 1,00 em itens.">
              <Input className={inputCls} {...text("perReal")} inputMode="numeric" />
            </FormField>
            <FormField label={`Validade ${dart} ${unit}`} suffix="meses" hint="0 = sem validade.">
              <Input className={inputCls} {...text("validity")} inputMode="numeric" />
            </FormField>
            <FormField label="Validade renovável" suffix="dias" hint="Após o último pedido. 0 = desligada.">
              <Input className={inputCls} {...text("rolling")} inputMode="numeric" />
            </FormField>
            <FormField label="Bônus de boas-vindas" suffix={unit} hint="No primeiro pedido pago. 0 = sem.">
              <Input className={inputCls} {...text("welcome")} inputMode="numeric" />
            </FormField>
          </div>
          <p className="text-xs text-slate-500">
            Cada pedido pago renova a validade; sem pedido dentro do prazo {art} {unit} vencem (o teto é a validade em meses). O cliente é avisado 7 dias antes.
          </p>
        </section>

        <section className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <h2 className="font-bold text-slate-900">Cashback e resgate</h2>
          <div className="grid items-start gap-4">
            <FormField label={`${cap(unit)} por R$ 1,00`} suffix={unit} hint={`${fem ? "Quantas" : "Quantos"} ${unit} valem R$ 1,00 de desconto.`}>
              <Input className={inputCls} {...text("cashPerReal")} inputMode="numeric" />
            </FormField>
            <FormField label="Mínimo para trocar" suffix={unit} hint="Saldo mínimo para pedir desconto.">
              <Input className={inputCls} {...text("cashMin")} inputMode="numeric" />
            </FormField>
            <FormField label="Teto do desconto" suffix="%" hint="Dos itens do pedido. 0 = sem teto.">
              <Input className={inputCls} {...text("cashCap")} inputMode="numeric" />
            </FormField>
            <FormField label="Pedido mínimo" prefix="R$" hint={`Em itens, para usar ${unit} (vale para todos os cupons de ${unit}).`}>
              <Input className={inputCls} {...text("redeemMin")} inputMode="decimal" />
            </FormField>
            <FormField label="Validade do cupom" suffix="dias" hint="Do cupom que o cliente resgata.">
              <Input className={inputCls} {...text("couponDays")} inputMode="numeric" />
            </FormField>
          </div>
          <p className="text-xs text-slate-500">O cupom de cashback nunca desconta a taxa de entrega.</p>
        </section>

        <section className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm lg:col-span-2 xl:col-span-1">
          <h2 className="font-bold text-slate-900">{`Níveis: ${tiers.TURISTA}, ${tiers.EXECUTIVA} e ${tiers.PRIMEIRA_CLASSE}`}</h2>
          <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-1">
            <FormField label="Janela de contagem" suffix="dias" hint="Período em que os pedidos pagos contam.">
              <Input className={inputCls} {...text("tierWindow")} inputMode="numeric" />
            </FormField>
            <FormField label={`${tiers.EXECUTIVA}: pedidos`} suffix="pedidos" hint="Na janela. 0 = níveis desligados.">
              <Input className={inputCls} {...text("execOrders")} inputMode="numeric" />
            </FormField>
            <FormField label={`${tiers.EXECUTIVA}: multiplicador`} suffix="%" hint={`120 = 1,2x ${art} ${unit}.`}>
              <Input className={inputCls} {...text("execPct")} inputMode="numeric" />
            </FormField>
            <FormField label={`${tiers.PRIMEIRA_CLASSE}: pedidos`} suffix="pedidos" hint={`Precisa de mais que ${fem ? "a" : "o"} ${tiers.EXECUTIVA}.`}>
              <Input className={inputCls} {...text("firstOrders")} inputMode="numeric" />
            </FormField>
            <FormField label={`${tiers.PRIMEIRA_CLASSE}: multiplicador`} suffix="%">
              <Input className={inputCls} {...text("firstPct")} inputMode="numeric" />
            </FormField>
            <FormField label="Benefício mensal" prefix="R$" hint={`Desconto para ${tiers.EXECUTIVA} e ${tiers.PRIMEIRA_CLASSE}. 0 = sem.`}>
              <Input className={inputCls} {...text("benefit")} inputMode="decimal" />
            </FormField>
            <FormField label="Pedido mínimo do benefício" prefix="R$" hint="Em itens.">
              <Input className={inputCls} {...text("benefitMin")} inputMode="decimal" />
            </FormField>
            <label className="flex items-center gap-2 text-sm text-slate-700 sm:col-span-2 xl:col-span-1">
              <Switch
                aria-label={`Frete grátis mensal ${fem ? "na" : "no"} ${tiers.PRIMEIRA_CLASSE}`}
                checked={form.freeShip}
                onCheckedChange={(checked) => setForm((prev) => ({ ...prev, freeShip: checked }))}
              />
              {`Frete grátis mensal (${tiers.PRIMEIRA_CLASSE})`}
            </label>
          </div>
          <p className="text-xs text-slate-500">
            Todo mês os clientes dos níveis ganham esses cupons automaticamente, de uso único e válidos por 31 dias. O nível sai dos pedidos pagos na janela e multiplica {art} {unit} {fem ? "ganhas" : "ganhos"} em cada pedido.
          </p>
        </section>
      </div>

      {previewReal && previewReal > 0 ? (
        <p className="text-xs text-slate-500">
          Exemplo: um pedido de R$ 50,00 em itens rende {(50 * previewReal).toLocaleString("pt-BR")} {unit}. O custo para a loja é
          definido pelo valor de desconto de cada recompensa abaixo.
        </p>
      ) : null}

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <h2 className="flex items-center gap-2 font-bold text-slate-900">
            <Gift className="h-5 w-5 text-slate-400" /> Recompensas
          </h2>
          <p className="text-xs text-slate-500">
            Cada recompensa troca X {unit} por um cupom pessoal de uso único: desconto em R$ nos itens ou 1 item grátis (escolha um produto).
          </p>
        </div>

        {data.rewards.length === 0 ? (
          <p className="text-sm text-slate-500">Nenhuma recompensa cadastrada. Sem elas o cliente acumula, mas não consegue trocar.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {data.rewards.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900">
                    {r.name} {r.isActive ? null : <span className="text-xs font-normal text-slate-400">(inativa)</span>}
                  </p>
                  <p className="text-xs text-slate-500">
                    {r.milesCost.toLocaleString("pt-BR")} {unit} →{" "}
                    {r.freeProductName ? `1 ${r.freeProductName} grátis` : `${formatCents(r.discountCents)} de desconto`}
                    {r.minOrderCents > 0 ? ` · pedido a partir de ${formatCents(r.minOrderCents)}` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="border-slate-300 text-slate-700"
                    onClick={() =>
                      setDraft({
                        id: r.id,
                        name: r.name,
                        milesCost: String(r.milesCost),
                        discount: centsToReais(r.discountCents),
                        minOrder: centsToReais(r.minOrderCents),
                        freeProductId: r.freeProductId ?? "",
                        isActive: r.isActive,
                      })
                    }
                  >
                    Editar
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-red-600"
                    aria-label={`Excluir ${r.name}`}
                    onClick={() => {
                      if (window.confirm(`Excluir a recompensa "${r.name}"? Cupons já resgatados continuam valendo.`)) {
                        rewardAction.run(() => deleteMilesReward({ id: r.id }));
                      }
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {draft ? (
          <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nome (ex.: R$ 10 de desconto)">
                <Input className={inputCls} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} maxLength={80} />
              </Field>
              <Field label={`Custo em ${unit}`}>
                <Input
                  className={inputCls}
                  value={draft.milesCost}
                  onChange={(e) => setDraft({ ...draft, milesCost: e.target.value })}
                  inputMode="numeric"
                />
              </Field>
              <Field label="Item grátis (opcional)">
                <select
                  className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900"
                  value={draft.freeProductId}
                  onChange={(e) => setDraft({ ...draft, freeProductId: e.target.value })}
                >
                  <option value="">Nenhum (usar desconto em R$)</option>
                  {data.products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({formatCents(p.priceCents)})
                    </option>
                  ))}
                </select>
              </Field>
              {draft.freeProductId ? null : (
                <Field label="Desconto (R$)">
                  <Input
                    className={inputCls}
                    value={draft.discount}
                    onChange={(e) => setDraft({ ...draft, discount: e.target.value })}
                    inputMode="decimal"
                  />
                </Field>
              )}
              <Field label="Pedido mínimo em itens (R$)">
                <Input
                  className={inputCls}
                  value={draft.minOrder}
                  onChange={(e) => setDraft({ ...draft, minOrder: e.target.value })}
                  inputMode="decimal"
                />
              </Field>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <Switch aria-label="Recompensa ativa" checked={draft.isActive} onCheckedChange={(v) => setDraft({ ...draft, isActive: v })} />
                Ativa (aparece para o cliente)
              </label>
              <div className="grid grid-cols-[auto_1fr] gap-2 sm:flex">
                <Button variant="outline" className="border-slate-300 text-slate-700" onClick={() => setDraft(null)}>
                  Cancelar
                </Button>
                <Button onClick={saveReward} disabled={rewardAction.isPending}>
                  {rewardAction.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Salvar recompensa
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <Button
            variant="outline"
            size="sm"
            className="border-slate-300 text-slate-700"
            onClick={() => {
              rewardAction.setError(null);
              setDraft(emptyDraft());
            }}
          >
            <Plus className="h-4 w-4" /> Nova recompensa
          </Button>
        )}
        {rewardAction.error ? <p className="rounded-xl bg-red-50 p-3 text-sm text-red-600">{rewardAction.error}</p> : null}
      </section>

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <h2 className="flex items-center gap-2 font-bold text-slate-900">
            <Target className="h-5 w-5 text-slate-400" /> Missões
          </h2>
          <p className="text-xs text-slate-500">
            Ex.: “Peça 3x no mês”. O progresso conta os pedidos pagos do período (semana de segunda a domingo ou mês civil) e o bônus
            em {unit} é pago uma vez por período.
          </p>
        </div>

        {data.missions.length === 0 ? (
          <p className="text-sm text-slate-500">Nenhuma missão cadastrada.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {data.missions.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900">
                    {m.name} {m.isActive ? null : <span className="text-xs font-normal text-slate-400">(inativa)</span>}
                  </p>
                  <p className="text-xs text-slate-500">
                    {m.targetOrders} pedido(s) {m.period === "WEEK" ? "na semana" : "no mês"}
                    {m.minOrderCents > 0 ? ` (a partir de ${formatCents(m.minOrderCents)} em itens)` : ""} → +
                    {m.bonusMiles.toLocaleString("pt-BR")} {unit}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="border-slate-300 text-slate-700"
                    onClick={() =>
                      setMission({
                        id: m.id,
                        name: m.name,
                        period: m.period,
                        target: String(m.targetOrders),
                        minOrder: centsToReais(m.minOrderCents),
                        bonus: String(m.bonusMiles),
                        isActive: m.isActive,
                      })
                    }
                  >
                    Editar
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-red-600"
                    aria-label={`Excluir ${m.name}`}
                    onClick={() => {
                      if (window.confirm(`Excluir a missão "${m.name}"?`)) {
                        missionAction.run(() => deleteMilesMission({ id: m.id }));
                      }
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {mission ? (
          <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nome (ex.: Peça 3x no mês)">
                <Input className={inputCls} value={mission.name} onChange={(e) => setMission({ ...mission, name: e.target.value })} maxLength={80} />
              </Field>
              <Field label="Período">
                <select
                  className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900"
                  value={mission.period}
                  onChange={(e) => setMission({ ...mission, period: e.target.value as "WEEK" | "MONTH" })}
                >
                  <option value="WEEK">Semana (segunda a domingo)</option>
                  <option value="MONTH">Mês</option>
                </select>
              </Field>
              <Field label="Meta (pedidos no período)">
                <Input className={inputCls} value={mission.target} onChange={(e) => setMission({ ...mission, target: e.target.value })} inputMode="numeric" />
              </Field>
              <Field label={`Bônus (${unit})`}>
                <Input className={inputCls} value={mission.bonus} onChange={(e) => setMission({ ...mission, bonus: e.target.value })} inputMode="numeric" />
              </Field>
              <Field label="Pedido mínimo em itens (R$)">
                <Input className={inputCls} value={mission.minOrder} onChange={(e) => setMission({ ...mission, minOrder: e.target.value })} inputMode="decimal" />
              </Field>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <Switch aria-label="Missão ativa" checked={mission.isActive} onCheckedChange={(v) => setMission({ ...mission, isActive: v })} />
                Ativa (aparece para o cliente)
              </label>
              <div className="grid grid-cols-[auto_1fr] gap-2 sm:flex">
                <Button variant="outline" className="border-slate-300 text-slate-700" onClick={() => setMission(null)}>
                  Cancelar
                </Button>
                <Button onClick={saveMission} disabled={missionAction.isPending}>
                  {missionAction.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Salvar missão
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <Button
            variant="outline"
            size="sm"
            className="border-slate-300 text-slate-700"
            onClick={() => {
              missionAction.setError(null);
              setMission(emptyMission());
            }}
          >
            <Plus className="h-4 w-4" /> Nova missão
          </Button>
        )}
        {missionAction.error ? <p className="rounded-xl bg-red-50 p-3 text-sm text-red-600">{missionAction.error}</p> : null}
      </section>
      </div>

      <StickySaveBar
        isDirty={isDirty}
        isPending={settingsAction.isPending}
        error={settingsAction.error}
        onDiscard={discard}
        onSave={saveSettings}
      />
    </div>
  );
}
