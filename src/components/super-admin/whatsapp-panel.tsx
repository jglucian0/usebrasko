"use client";

import { CheckCircle2, Circle, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { connectWhatsappChannelAction, disconnectWhatsappChannelAction } from "@/actions/super-admin";
import type { ChecklistItem } from "@/core/whatsapp/platform-checklist";
import type { WhatsappChannelOverview } from "@/infra/super-admin/whatsapp";

import { WhatsappTemplates, type TemplateStoreUrl } from "./whatsapp-templates";

const field =
  "h-10 w-full rounded-lg border border-white/10 bg-white/5 px-3 text-sm text-white placeholder:text-slate-500 focus:border-[#FF5A1F] focus:outline-none focus:ring-1 focus:ring-[#FF5A1F]";
const card = "rounded-2xl border border-white/10 bg-white/[0.03] p-5";

const STEPS = [
  "No Gerenciador de Negócios da Brasko, crie uma conta do WhatsApp Business (WABA) só para este cliente e adicione o número dele. Uma conta por cliente é o que separa o faturamento.",
  "Na conta do cliente, em Formas de pagamento, cadastre o cartão que vai pagar as conversas dele.",
  "Crie (ou reaproveite) o usuário do sistema do app do chatbot e atribua a ele a conta do cliente, com as permissões whatsapp_business_messaging e whatsapp_business_management. Gere o token (sem expiração).",
  "Crie e envie para aprovação, na conta do cliente, os modelos de mensagem que ele vai usar (carrinho, resgate, etc.). Modelos pertencem à conta e não passam de uma para outra.",
  "Copie o ID do número e o ID da conta do WhatsApp Business (ficam em WhatsApp Manager, na conta do cliente).",
  "Cole os três dados no formulário da loja abaixo e conecte. O sistema confere o token, guarda cifrado e inscreve o app do chatbot na conta, e as mensagens do número passam a chegar neste webhook.",
];

export function WhatsappPanel({
  checklist,
  stores,
  webhookUrl,
  tableReady,
  templatesConfigured,
  storeUrls,
}: {
  checklist: ChecklistItem[];
  stores: WhatsappChannelOverview[];
  webhookUrl: string | null;
  tableReady: boolean;
  templatesConfigured: Record<string, boolean>;
  storeUrls: TemplateStoreUrl[];
}) {
  const pending = checklist.filter((i) => !i.ok).length;

  return (
    <div className="space-y-6">
      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-white">Plataforma</h2>
          <span className={pending === 0 ? "text-sm font-semibold text-emerald-400" : "text-sm font-semibold text-amber-400"}>
            {pending === 0 ? "Tudo pronto" : `${pending} pendente${pending > 1 ? "s" : ""}`}
          </span>
        </div>
        <ul className="mt-4 space-y-3">
          {checklist.map((item) => (
            <li key={item.id} className="flex gap-3">
              {item.ok ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" /> : <Circle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />}
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white">{item.label}</p>
                {item.ok ? null : <p className="mt-0.5 text-sm text-slate-400">{item.hint}</p>}
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs text-slate-500">Estas são variáveis do servidor: só mostramos se estão definidas (nunca o valor). Para mudar, atualize os segredos do Worker e faça o deploy.</p>
      </section>

      <section className={card}>
        <h2 className="text-base font-bold text-white">Webhook (os dois apps da Meta)</h2>
        <p className="mt-2 text-sm text-slate-400">Cole este endereço no webhook do app de verificação e do app do chatbot, assinando o campo messages. A mesma URL serve para todas as lojas.</p>
        <code className="mt-3 block break-all rounded-lg bg-black/40 px-3 py-2 text-sm text-slate-200">{webhookUrl ?? "Defina PLATFORM_PANEL_HOST para ver o endereço."}</code>
        <p className="mt-3 text-xs text-slate-500">O Verificar token é o valor de WHATSAPP_VERIFY_TOKEN, igual nos dois apps.</p>
      </section>

      <section className={card}>
        <h2 className="text-base font-bold text-white">Passo a passo para um cliente novo</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-slate-300">
          {STEPS.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      </section>

      <WhatsappTemplates configured={templatesConfigured} stores={storeUrls} />

      <section className="space-y-3">
        <h2 className="text-base font-bold text-white">Número de cada loja</h2>
        {!tableReady ? (
          <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">Rode npm run db:migrate-whatsapp-channels em produção para liberar esta lista.</p>
        ) : (
          stores.map((s) => <StoreRow key={s.tenantId} store={s} />)
        )}
      </section>
    </div>
  );
}

function StoreRow({ store }: { store: WhatsappChannelOverview }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [phoneNumberId, setPhoneNumberId] = useState("");
  const [wabaId, setWabaId] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const ch = store.channel;

  function connect() {
    setError(null);
    setNotice(null);
    start(async () => {
      const result = await connectWhatsappChannelAction({ tenantId: store.tenantId, phoneNumberId, wabaId, accessToken });
      if (!result.ok) return setError(result.error);
      setAccessToken("");
      setOpen(false);
      setNotice(
        result.data.subscribed
          ? `Conectado${result.data.displayPhone ? ` (${result.data.displayPhone})` : ""}. As mensagens do número já chegam.`
          : `Conectado, mas o app não foi inscrito na conta: ${result.data.subscribeError ?? "erro desconhecido"}. Confira as permissões do token e conecte de novo.`,
      );
      router.refresh();
    });
  }

  function disconnect() {
    if (!window.confirm(`Desconectar o WhatsApp de "${store.name}"? A loja deixa de enviar e receber por ele.`)) return;
    start(async () => {
      const result = await disconnectWhatsappChannelAction({ tenantId: store.tenantId });
      if (!result.ok) return setError(result.error);
      router.refresh();
    });
  }

  return (
    <div className={card}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-white">{store.name}</p>
          <p className="text-xs text-slate-500">{store.slug}</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => setOpen((v) => !v)} className="rounded-lg border border-white/10 px-3 py-1.5 text-sm font-semibold text-slate-200 hover:bg-white/10">
            {ch ? "Trocar número ou token" : "Conectar número"}
          </button>
          {ch ? (
            <button type="button" onClick={disconnect} disabled={pending} className="rounded-lg border border-red-500/30 px-3 py-1.5 text-sm font-semibold text-red-300 hover:bg-red-500/10 disabled:opacity-50">
              Desconectar
            </button>
          ) : null}
        </div>
      </div>

      {ch ? (
        <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm text-slate-300 sm:grid-cols-2">
          <div>Número: <span className="text-white">{ch.displayPhone ?? "—"}</span></div>
          <div>ID do número: <span className="text-white">{ch.phoneNumberId}</span></div>
          <div>Conta (WABA): <span className="text-white">{ch.wabaId}</span></div>
          <div>Token: <span className="text-white">termina em {ch.tokenLast4 || "—"}</span></div>
          <div className="sm:col-span-2">
            Webhook: {ch.subscribed ? <span className="text-emerald-400">app inscrito na conta</span> : <span className="text-amber-400">NÃO inscrito{ch.subscribeError ? `: ${ch.subscribeError}` : ""}</span>}
          </div>
        </dl>
      ) : (
        <p className="mt-3 text-sm text-slate-500">
          {store.isPlatformDefault ? "Sem número próprio: usa o número do ambiente (loja original)." : "Sem número conectado: esta loja não envia nem recebe nada pelo WhatsApp."}
        </p>
      )}

      {notice ? <p className="mt-3 text-sm text-emerald-300">{notice}</p> : null}

      {open ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <input className={field} inputMode="numeric" placeholder="ID do número" value={phoneNumberId} onChange={(e) => setPhoneNumberId(e.target.value)} autoComplete="off" />
          <input className={field} inputMode="numeric" placeholder="ID da conta (WABA)" value={wabaId} onChange={(e) => setWabaId(e.target.value)} autoComplete="off" />
          <input className={field} type="password" placeholder="Token do usuário do sistema" value={accessToken} onChange={(e) => setAccessToken(e.target.value)} autoComplete="off" />
          <div className="sm:col-span-3 flex items-center gap-3">
            <button type="button" onClick={connect} disabled={pending || !phoneNumberId || !wabaId || !accessToken} className="inline-flex items-center gap-2 rounded-lg bg-[#FF5A1F] px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Conectar
            </button>
            <span className="text-xs text-slate-500">O token é cifrado no servidor e não volta para esta tela.</span>
          </div>
        </div>
      ) : null}
      {error ? <p className="mt-3 text-sm text-red-300">{error}</p> : null}
    </div>
  );
}
