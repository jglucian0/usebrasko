"use client";

import { CheckCircle2, Copy, KeyRound, Loader2, ShieldCheck, TriangleAlert } from "lucide-react";
import { useState } from "react";

import { confirmAsaasWebhookManual, connectAsaas, disconnectAsaas, retryAsaasWebhook, type ConnectOutcome } from "@/actions/payments-admin";
import type { ActionResult } from "@/actions/result";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ASAAS_ENVIRONMENT_LABEL, maskKey, type AsaasEnvironment } from "@/core/payments/asaas-connection";
import type { PaymentConnectionState } from "@/infra/payments/connection-state";
import { cn } from "@/lib/utils";

import { FormField } from "./form-field";
import { useRunAction } from "./use-run-action";

const inputCls = "border-slate-300 bg-white text-slate-900";
const cardCls = "space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";

type Manual = { url: string; token: string; reason: string };

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-1">
      <p className="text-xs font-semibold text-slate-600">{label}</p>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 break-all rounded-lg bg-slate-100 px-2.5 py-2 text-xs text-slate-800">{value}</code>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            } catch {
              /* sem permissão da área de transferência: o texto está visível para copiar à mão */
            }
          }}
          className="shrink-0 border-slate-300 bg-white text-slate-900"
        >
          <Copy className="mr-1 h-3.5 w-3.5" /> {copied ? "Copiado" : "Copiar"}
        </Button>
      </div>
    </div>
  );
}

/** Configurações → Pagamentos: conecta a conta Asaas DA LOJA (o dinheiro cai direto nela, não na do sistema). */
export function PaymentConnectionForm({ state, defaultEmail = "" }: { state: PaymentConnectionState; defaultEmail?: string }) {
  const { run, isPending, error, setError } = useRunAction();
  const [environment, setEnvironment] = useState<AsaasEnvironment>(state.view.environment ?? "PRODUCTION");
  const [apiKey, setApiKey] = useState("");
  const [alertEmail, setAlertEmail] = useState(defaultEmail);
  const [manual, setManual] = useState<Manual | null>(null);
  const [showForm, setShowForm] = useState(!state.view.connected);
  const [done, setDone] = useState<string | null>(null);

  const { view } = state;

  function handleOutcome(data: ConnectOutcome) {
    setApiKey("");
    setShowForm(false);
    if (data.webhook === "REGISTERED") {
      setManual(null);
      setDone("Tudo certo! Sua conta está conectada e os pagamentos já voltam para o sistema sozinhos.");
    } else {
      setDone(null);
      setManual({ ...data.manual, reason: data.reason });
    }
  }

  function connect() {
    setDone(null);
    run(() => connectAsaas({ environment, apiKey, alertEmail }) as Promise<ActionResult<ConnectOutcome>>, handleOutcome);
  }

  function retry() {
    setDone(null);
    run(() => retryAsaasWebhook({ alertEmail }), handleOutcome);
  }

  function confirmManual() {
    run(
      () => confirmAsaasWebhookManual(),
      () => {
        setManual(null);
        setDone("Pronto! Marquei o cadastro como feito. Faça um pagamento de teste para confirmar que chega aqui.");
      },
    );
  }

  function disconnect() {
    if (!window.confirm("Desconectar a conta do Asaas? A loja deixa de aceitar Pix e cartão pelo site até conectar de novo.")) return;
    setDone(null);
    run(
      () => disconnectAsaas(),
      () => {
        setManual(null);
        setShowForm(true);
      },
    );
  }

  return (
    <div className="space-y-4">
      {state.platformEnv && !view.connected ? (
        <p className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
          <ShieldCheck className="mr-1.5 inline h-4 w-4 text-slate-500" />
          Hoje sua loja recebe pela conta do Asaas configurada junto com o sistema. Se preferir receber na sua própria conta, conecte abaixo.
        </p>
      ) : null}

      <section className={cardCls}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 font-bold text-slate-900">
              <KeyRound className="h-5 w-5 text-slate-400" /> Pix e cartão pelo site (Asaas)
            </h2>
            <p className="mt-1 text-sm text-slate-600">O dinheiro das vendas cai direto na SUA conta do Asaas. O sistema nunca fica com o seu dinheiro.</p>
          </div>
          <span
            className={cn(
              "shrink-0 rounded-full px-2.5 py-1 text-xs font-bold",
              view.ready ? "bg-emerald-100 text-emerald-800" : view.connected ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-500",
            )}
          >
            {view.ready ? "Ativo" : view.connected ? "Falta um passo" : "Não conectado"}
          </span>
        </div>

        {done ? (
          <p className="flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> {done}
          </p>
        ) : null}

        {view.connected ? (
          <div className="space-y-1 rounded-xl bg-slate-50 p-3 text-sm">
            <p>
              <span className="font-semibold">Conta:</span> {view.environment ? ASAAS_ENVIRONMENT_LABEL[view.environment] : ""}
            </p>
            <p>
              <span className="font-semibold">Chave:</span> {maskKey(state.last4 ?? "")}
            </p>
            <p className="text-xs text-slate-500">A chave fica guardada protegida e não aparece de novo, por segurança.</p>
          </div>
        ) : null}

        {view.connected && !view.ready && !manual ? (
          <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
            <p className="flex items-start gap-2 text-sm font-semibold text-amber-900">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
              Sua conta está conectada, mas ainda não avisa o sistema quando um pagamento entra. Enquanto isso, o Pix e o cartão ficam desligados.
            </p>
            {state.webhookError ? <p className="text-xs text-amber-800">{state.webhookError}</p> : null}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <FormField label="E-mail para avisos do Asaas" className="flex-1">
                <Input className={inputCls} type="email" value={alertEmail} onChange={(e) => setAlertEmail(e.target.value)} />
              </FormField>
              <Button type="button" onClick={retry} disabled={isPending || !alertEmail} className="h-11 bg-amber-500 font-bold text-slate-900 hover:bg-amber-400">
                {isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null} Tentar de novo
              </Button>
            </div>
          </div>
        ) : null}

        {manual ? (
          <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
            <p className="flex items-start gap-2 text-sm font-semibold text-amber-900">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
              Não consegui avisar o Asaas sozinho{manual.reason ? ` (${manual.reason})` : ""}. Falta um passo manual, é rápido:
            </p>
            <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-800">
              <li>No Asaas, abra Integrações, depois Avisos automáticos (Webhooks), e clique em novo aviso.</li>
              <li>Cole o endereço e o token abaixo, escolha a versão v3 e marque os eventos de cobrança.</li>
              <li>Volte aqui e clique em &quot;Já cadastrei&quot;.</li>
            </ol>
            <CopyField label="Endereço (URL)" value={manual.url} />
            <CopyField label="Token de autenticação" value={manual.token} />
            <p className="text-xs font-semibold text-amber-900">Copie o token agora: ele não será mostrado de novo. Se perder, é só clicar em &quot;Tentar de novo&quot; para gerar outro.</p>
            <Button type="button" onClick={confirmManual} disabled={isPending} className="h-11 bg-amber-500 font-bold text-slate-900 hover:bg-amber-400">
              Já cadastrei
            </Button>
          </div>
        ) : null}

        {showForm ? (
          <div className="space-y-4 border-t border-slate-100 pt-4">
            <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-700">
              <li>Entre na sua conta do Asaas e abra Integrações, depois Chaves de API.</li>
              <li>Gere uma chave nova e copie.</li>
              <li>Cole abaixo. Eu confiro com o Asaas e ligo o aviso de pagamentos sozinha.</li>
            </ol>

            <fieldset className="grid gap-2 sm:grid-cols-2">
              <legend className="mb-1 text-sm font-medium text-slate-700">Essa chave é de qual conta?</legend>
              {(["PRODUCTION", "SANDBOX"] as const).map((env) => (
                <label key={env} className={cn("flex cursor-pointer items-center gap-2 rounded-xl border-2 p-3 text-sm font-semibold", environment === env ? "border-amber-500 bg-amber-50" : "border-slate-200")}>
                  <input type="radio" name="asaas-env" checked={environment === env} onChange={() => setEnvironment(env)} className="accent-amber-500" />
                  {ASAAS_ENVIRONMENT_LABEL[env]}
                </label>
              ))}
            </fieldset>

            <FormField label="Chave de API do Asaas">
              <Input className={inputCls} type="password" autoComplete="off" spellCheck={false} value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="$aact_..." />
            </FormField>
            <FormField label="E-mail para avisos do Asaas" hint="O Asaas manda um aviso para este e-mail se o aviso de pagamentos parar de funcionar.">
              <Input className={inputCls} type="email" value={alertEmail} onChange={(e) => setAlertEmail(e.target.value)} placeholder="voce@minhaloja.com.br" />
            </FormField>

            {!state.publicAddress ? (
              <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                Este endereço do sistema não é público (https), então o aviso automático de pagamentos não consegue ser registrado daqui. Em produção funciona; em testes locais eu mostro o passo manual.
              </p>
            ) : null}

            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={connect} disabled={isPending || apiKey.trim().length < 30 || !alertEmail} className="h-11 bg-amber-500 px-6 font-bold text-slate-900 hover:bg-amber-400">
                {isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
                Conectar e ativar
              </Button>
              {view.connected ? (
                <Button type="button" variant="outline" onClick={() => setShowForm(false)} className="h-11 border-slate-300 bg-white text-slate-900">
                  Cancelar
                </Button>
              ) : null}
            </div>
          </div>
        ) : view.connected ? (
          <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
            <Button type="button" variant="outline" onClick={() => { setError(null); setShowForm(true); }} className="border-slate-300 bg-white text-slate-900">
              Trocar a chave
            </Button>
            <Button type="button" variant="outline" onClick={disconnect} disabled={isPending} className="border-red-200 bg-white text-red-700 hover:bg-red-50">
              Desconectar
            </Button>
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="rounded-lg bg-red-50 p-2.5 text-sm font-semibold text-red-700">
            {error}
          </p>
        ) : null}
      </section>
    </div>
  );
}

