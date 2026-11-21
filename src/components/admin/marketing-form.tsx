"use client";

import { Megaphone, Percent, Send } from "lucide-react";
import { useCallback, useState } from "react";

import { saveMarketingSettings, type AdminMarketing } from "@/actions/admin";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

import { FormField } from "./form-field";
import { centsToReais, reaisToCents } from "./money";
import { isFormDirty, StickySaveBar } from "./sticky-save-bar";
import { Toast, type ToastState } from "./toast";
import { useRunAction } from "./use-run-action";

const inputCls = "border-slate-300 bg-white text-slate-900";

const toInt = (value: string): number | null => {
  const n = Number(value.trim());
  return Number.isInteger(n) ? n : null;
};

export function MarketingForm({ data }: { data: AdminMarketing }) {
  const { config, stats } = data;
  const { run, isPending, error, setError } = useRunAction();
  const [toast, setToast] = useState<ToastState>(null);
  const dismiss = useCallback(() => setToast(null), []);

  const saved = {
    enabled: config.enabled,
    minPercent: String(config.discountMinPercent),
    maxPercent: String(config.discountMaxPercent),
    fanBonus: String(config.fanBonusPercent),
    validHours: String(config.couponValidHours),
    minOrder: centsToReais(config.couponMinOrderCents),
    minDays: String(config.minDaysBetween),
    fromHour: String(config.sendFromHour),
    untilHour: String(config.sendUntilHour),
    targetAtRisk: config.targetAtRisk,
    targetLost: config.targetLost,
    targetNew: config.targetNew,
    targetFrequent: config.targetFrequent,
    maxPerDay: String(config.maxPerDay),
  };
  const [enabled, setEnabled] = useState(saved.enabled);
  const [minPercent, setMinPercent] = useState(saved.minPercent);
  const [maxPercent, setMaxPercent] = useState(saved.maxPercent);
  const [fanBonus, setFanBonus] = useState(saved.fanBonus);
  const [validHours, setValidHours] = useState(saved.validHours);
  const [minOrder, setMinOrder] = useState(saved.minOrder);
  const [minDays, setMinDays] = useState(saved.minDays);
  const [fromHour, setFromHour] = useState(saved.fromHour);
  const [untilHour, setUntilHour] = useState(saved.untilHour);
  const [targetAtRisk, setTargetAtRisk] = useState(saved.targetAtRisk);
  const [targetLost, setTargetLost] = useState(saved.targetLost);
  const [targetNew, setTargetNew] = useState(saved.targetNew);
  const [targetFrequent, setTargetFrequent] = useState(saved.targetFrequent);
  const [maxPerDay, setMaxPerDay] = useState(saved.maxPerDay);
  const isDirty = isFormDirty(
    {
      enabled,
      minPercent,
      maxPercent,
      fanBonus,
      validHours,
      minOrder,
      minDays,
      fromHour,
      untilHour,
      targetAtRisk,
      targetLost,
      targetNew,
      targetFrequent,
      maxPerDay,
    },
    saved,
  );

  function discard() {
    setError(null);
    setEnabled(saved.enabled);
    setMinPercent(saved.minPercent);
    setMaxPercent(saved.maxPercent);
    setFanBonus(saved.fanBonus);
    setValidHours(saved.validHours);
    setMinOrder(saved.minOrder);
    setMinDays(saved.minDays);
    setFromHour(saved.fromHour);
    setUntilHour(saved.untilHour);
    setTargetAtRisk(saved.targetAtRisk);
    setTargetLost(saved.targetLost);
    setTargetNew(saved.targetNew);
    setTargetFrequent(saved.targetFrequent);
    setMaxPerDay(saved.maxPerDay);
  }

  function handleSave() {
    const values = {
      discountMinPercent: toInt(minPercent),
      discountMaxPercent: toInt(maxPercent),
      fanBonusPercent: toInt(fanBonus),
      couponValidHours: toInt(validHours),
      couponMinOrderCents: reaisToCents(minOrder),
      minDaysBetween: toInt(minDays),
      sendFromHour: toInt(fromHour),
      sendUntilHour: toInt(untilHour),
      maxPerDay: toInt(maxPerDay),
    };
    if (Object.values(values).some((v) => v === null)) {
      setError("Confira os campos: use apenas números válidos.");
      return;
    }
    run(
      () =>
        saveMarketingSettings({
          enabled,
          targetAtRisk,
          targetLost,
          targetNew,
          targetFrequent,
          ...(values as { [K in keyof typeof values]: number }),
        }),
      () => setToast({ kind: "success", message: "Configurações de marketing salvas." }),
    );
  }

  return (
    <div className="space-y-6 pb-24">
      <Toast toast={toast} onDismiss={dismiss} />

      {stats.waitingTemplate30d > 0 && !data.whatsappTemplateConfigured ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          {stats.waitingTemplate30d} cliente(s) ficaram de fora por terem falado com a loja há mais de 24 h. Fora desse prazo o
          WhatsApp só permite mensagem com template aprovado (variável <b>WHATSAPP_TEMPLATE_WINBACK</b>).
        </p>
      ) : null}

      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Megaphone className="h-4 w-4 text-slate-400" /> Campanha de resgate
            </p>
            <p className="text-xs text-slate-500">Desligada = nenhuma mensagem de marketing é enviada.</p>
          </div>
          <Switch aria-label="Ligar campanha de resgate" checked={enabled} onCheckedChange={setEnabled} />
        </div>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <div>
            <h2 className="flex items-center gap-2 font-bold text-slate-900">
              <Percent className="h-5 w-5 text-slate-400" /> Regras do cupom sorteado
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Cada cliente recebe um valor aleatório entre o mínimo e o máximo, só sobre os itens (não vale na taxa de entrega).
            </p>
          </div>
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <FormField label="Desconto mínimo" suffix="%">
              <Input className={inputCls} value={minPercent} onChange={(e) => setMinPercent(e.target.value)} inputMode="numeric" />
            </FormField>
            <FormField label="Desconto máximo" suffix="%">
              <Input className={inputCls} value={maxPercent} onChange={(e) => setMaxPercent(e.target.value)} inputMode="numeric" />
            </FormField>
            <FormField label="Bônus para fãs" suffix="%" hint="Somado ao sorteio para quem pede muito.">
              <Input className={inputCls} value={fanBonus} onChange={(e) => setFanBonus(e.target.value)} inputMode="numeric" />
            </FormField>
            <FormField label="Validade do cupom" suffix="horas">
              <Input className={inputCls} value={validHours} onChange={(e) => setValidHours(e.target.value)} inputMode="numeric" />
            </FormField>
            <FormField label="Pedido mínimo" prefix="R$" hint="Valor mínimo em itens para usar o cupom.">
              <Input className={inputCls} value={minOrder} onChange={(e) => setMinOrder(e.target.value)} inputMode="decimal" />
            </FormField>
          </div>
        </section>

        <section className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <h2 className="flex items-center gap-2 font-bold text-slate-900">
            <Send className="h-5 w-5 text-slate-400" /> Público-alvo e janela de envio
          </h2>
          <div className="flex items-center justify-between gap-4 rounded-xl bg-slate-50 p-3">
            <p className="text-sm font-semibold text-slate-900">Clientes em risco (estão atrasados para pedir de novo)</p>
            <Switch aria-label="Incluir clientes em risco" checked={targetAtRisk} onCheckedChange={setTargetAtRisk} />
          </div>
          <div className="flex items-center justify-between gap-4 rounded-xl bg-slate-50 p-3">
            <p className="text-sm font-semibold text-slate-900">Clientes perdidos (60+ dias sem pedir)</p>
            <Switch aria-label="Incluir clientes perdidos" checked={targetLost} onCheckedChange={setTargetLost} />
          </div>
          <div className="flex items-center justify-between gap-4 rounded-xl bg-slate-50 p-3">
            <p className="text-sm font-semibold text-slate-900">Clientes novos (um pedido só: convite ao segundo pedido, uma vez)</p>
            <Switch aria-label="Incluir clientes novos" checked={targetNew} onCheckedChange={setTargetNew} />
          </div>
          <div className="flex items-center justify-between gap-4 rounded-xl bg-slate-50 p-3">
            <p className="text-sm font-semibold text-slate-900">
              Clientes fiéis (lembrete na hora do pedido de sempre, com o desconto mínimo)
            </p>
            <Switch aria-label="Incluir clientes fiéis" checked={targetFrequent} onCheckedChange={setTargetFrequent} />
          </div>
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <FormField label="Limite de mensagens por dia" hint="Soma de todas as campanhas acima. 0 = sem limite.">
              <Input className={inputCls} value={maxPerDay} onChange={(e) => setMaxPerDay(e.target.value)} inputMode="numeric" />
            </FormField>
          </div>
          <div className="grid items-start gap-4 sm:grid-cols-3">
            <FormField label="Intervalo" suffix="dias" hint="Entre mensagens.">
              <Input className={inputCls} value={minDays} onChange={(e) => setMinDays(e.target.value)} inputMode="numeric" />
            </FormField>
            <FormField label="A partir das" suffix="horas">
              <Input className={inputCls} value={fromHour} onChange={(e) => setFromHour(e.target.value)} inputMode="numeric" />
            </FormField>
            <FormField label="Até as" suffix="horas">
              <Input className={inputCls} value={untilHour} onChange={(e) => setUntilHour(e.target.value)} inputMode="numeric" />
            </FormField>
          </div>
          <p className="text-xs text-slate-500">
            Só envia com a loja aberta e para quem já conversou com vocês no WhatsApp. Quem responde PARAR nunca mais recebe.
          </p>
        </section>
      </div>

      <StickySaveBar isDirty={isDirty} isPending={isPending} error={error} onDiscard={discard} onSave={handleSave} />
    </div>
  );
}
