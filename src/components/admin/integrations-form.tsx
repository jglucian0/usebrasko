"use client";

import { BarChart3, Loader2, Plug, TriangleAlert } from "lucide-react";
import { useState } from "react";

import { connectSaipos, disconnectSaipos, saveMarketingSettingsForStore } from "@/actions/integrations-admin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { IntegrationsView } from "@/infra/integrations/store";
import { cn } from "@/lib/utils";

import { FormField } from "./form-field";
import { useRunAction } from "./use-run-action";

const inputCls = "border-slate-300 bg-white text-slate-900";
const cardCls = "space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";
const primaryCls = "h-11 bg-brand font-bold text-brand-fg hover:bg-brand";

function Badge({ on, label }: { on: boolean; label: string }) {
  return (
    <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-xs font-bold", on ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-500")}>
      {label}
    </span>
  );
}

function SaiposCard({ view, publicUrl }: { view: IntegrationsView; publicUrl: string }) {
  const { run, isPending, error } = useRunAction();
  const [partnerId, setPartnerId] = useState(view.saipos.partnerId);
  const [storeId, setStoreId] = useState(view.saipos.storeId);
  const [secret, setSecret] = useState("");
  const [webhook, setWebhook] = useState<string | null>(null);
  const own = view.saipos.source === "STORE";

  function connect() {
    run(
      () => connectSaipos({ partnerId, secret, storeId }),
      (data) => {
        setSecret("");
        setWebhook(`${publicUrl}/api/webhooks/saipos/${data.webhookKey}?secret=${data.webhookSecret}`);
      },
    );
  }

  function disconnect() {
    if (!window.confirm("Desconectar o Saipos? Os próximos pedidos deixam de ir para o PDV.")) return;
    run(() => disconnectSaipos(), () => setWebhook(null));
  }

  return (
    <section className={cardCls}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 font-bold text-slate-900">
            <Plug className="h-5 w-5 text-slate-400" /> PDV Saipos
          </h2>
          <p className="mt-1 text-sm text-slate-600">Os pedidos desta loja vão para a conta Saipos informada aqui, e para nenhuma outra.</p>
        </div>
        <Badge on={view.saipos.connected} label={view.saipos.connected ? "Conectado" : "Não conectado"} />
      </div>

      {view.saipos.source === "ENV" ? (
        <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">Hoje esta loja usa a conta Saipos configurada no servidor. Preencha abaixo só se quiser trocar.</p>
      ) : null}

      <div className="grid items-start gap-4 sm:grid-cols-3">
        <FormField label="ID do parceiro">
          <Input className={inputCls} value={partnerId} autoComplete="off" onChange={(e) => setPartnerId(e.target.value)} />
        </FormField>
        <FormField label="Segredo" hint={own ? "Digite de novo para trocar." : undefined}>
          <Input className={inputCls} type="password" value={secret} autoComplete="new-password" onChange={(e) => setSecret(e.target.value)} />
        </FormField>
        <FormField label="Código da loja" info="O cod_store que o Saipos deu para esta loja.">
          <Input className={inputCls} value={storeId} autoComplete="off" onChange={(e) => setStoreId(e.target.value)} />
        </FormField>
      </div>

      {webhook ? (
        <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
          <p className="flex items-start gap-2 text-sm font-semibold text-amber-900">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
            Cadastre este endereço no Saipos (Configuração de Webhooks). Copie agora: ele não aparece de novo.
          </p>
          <code className="block break-all rounded-lg bg-white px-2.5 py-2 text-xs text-slate-800">{webhook}</code>
        </div>
      ) : null}

      {error ? <p role="alert" className="text-sm font-semibold text-red-600">{error}</p> : null}

      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={connect} disabled={isPending || !partnerId || !secret || !storeId} className={primaryCls}>
          {isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null} {own ? "Atualizar conexão" : "Conectar Saipos"}
        </Button>
        {own ? (
          <Button type="button" variant="outline" onClick={disconnect} disabled={isPending} className="h-11 border-slate-300 bg-white text-slate-900">
            Desconectar
          </Button>
        ) : null}
      </div>
    </section>
  );
}

function MarketingCard({ view }: { view: IntegrationsView }) {
  const { run, isPending, error } = useRunAction();
  const [form, setForm] = useState({ ...view.marketing, metaCapiToken: "" });
  const set = (key: "metaPixelId" | "metaCapiToken" | "gaMeasurementId") => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <section className={cardCls}>
      <div>
        <h2 className="flex items-center gap-2 font-bold text-slate-900">
          <BarChart3 className="h-5 w-5 text-slate-400" /> Anúncios e análise
        </h2>
        <p className="mt-1 text-sm text-slate-600">Contas desta loja. Em branco, nada é enviado.</p>
      </div>

      {view.marketing.serverProvided.length > 0 ? (
        <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
          Vindo da configuração do servidor: {view.marketing.serverProvided.join(", ")}. Preencha abaixo só se quiser trocar.
        </p>
      ) : null}

      <div className="grid items-start gap-4 sm:grid-cols-2">
        <FormField label="ID do Meta Pixel">
          <Input className={inputCls} inputMode="numeric" value={form.metaPixelId} onChange={set("metaPixelId")} />
        </FormField>
        <FormField label="Token da API de Conversões" hint={view.marketing.hasCapiToken ? "Salvo. Em branco mantém o atual." : "Opcional."}>
          <Input className={inputCls} type="password" autoComplete="new-password" value={form.metaCapiToken} onChange={set("metaCapiToken")} />
        </FormField>
        <FormField label="ID do Google Analytics" hint="Formato G-XXXXXXXXXX.">
          <Input className={inputCls} value={form.gaMeasurementId} onChange={set("gaMeasurementId")} />
        </FormField>
      </div>

      {error ? <p role="alert" className="text-sm font-semibold text-red-600">{error}</p> : null}

      <Button
        type="button"
        disabled={isPending}
        onClick={() =>
          run(
            () =>
              saveMarketingSettingsForStore({
                metaPixelId: form.metaPixelId,
                metaCapiToken: form.metaCapiToken,
                gaMeasurementId: form.gaMeasurementId,
              }),
            () => setForm((f) => ({ ...f, metaCapiToken: "" })),
          )
        }
        className={primaryCls}
      >
        {isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null} Salvar
      </Button>
    </section>
  );
}

/** Configurações → Integrações: as contas externas DESTA loja. */
export function IntegrationsForm({ view, publicUrl }: { view: IntegrationsView; publicUrl: string }) {
  return (
    <div className="space-y-4">
      <SaiposCard view={view} publicUrl={publicUrl} />
      <MarketingCard view={view} />
    </div>
  );
}
