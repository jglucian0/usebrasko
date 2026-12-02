"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";

import { renderTemplateExample, TEMPLATE_SPECS, templateButtonUrl, type TemplateSpec } from "@/core/whatsapp/templates";

const card = "rounded-2xl border border-white/10 bg-white/[0.03] p-5";

export type TemplateStoreUrl = { name: string; slug: string; baseUrl: string | null };

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          /* sem permissão da área de transferência: o texto continua selecionável na tela */
        }
      }}
      className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:bg-white/10"
    >
      {done ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
      {done ? "Copiado" : label}
    </button>
  );
}

function Spec({ spec, configured, stores }: { spec: TemplateSpec; configured: boolean; stores: TemplateStoreUrl[] }) {
  return (
    <article className={card}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-bold text-white">{spec.title}</h3>
          <p className="mt-0.5 text-sm text-slate-400">{spec.when}</p>
        </div>
        <span className={configured ? "text-xs font-semibold text-emerald-400" : "text-xs font-semibold text-amber-400"}>
          {configured ? "Nome configurado no servidor" : "Falta definir o nome no servidor"}
        </span>
      </div>

      <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm text-slate-300 sm:grid-cols-2">
        <div>
          Nome sugerido: <code className="text-white">{spec.suggestedName}</code>
        </div>
        <div>
          Variável do servidor: <code className="text-white">{spec.envVar}</code>
        </div>
        <div>
          Categoria: <span className="text-white">{spec.category === "MARKETING" ? "Marketing" : "Utilidade"}</span>
        </div>
        <div>
          Idioma: <span className="text-white">Português (BR) — {spec.language}</span>
        </div>
      </dl>

      <div className="mt-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Corpo (cole na Meta)</p>
          <CopyButton text={spec.body} label="Copiar corpo" />
        </div>
        <p className="mt-1.5 whitespace-pre-wrap rounded-lg bg-black/40 px-3 py-2 text-sm text-slate-200">{spec.body}</p>
      </div>

      {spec.footer ? (
        <div className="mt-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Rodapé</p>
            <CopyButton text={spec.footer} label="Copiar rodapé" />
          </div>
          <p className="mt-1.5 rounded-lg bg-black/40 px-3 py-2 text-sm text-slate-200">{spec.footer}</p>
        </div>
      ) : null}

      <div className="mt-4 overflow-x-auto">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Variáveis e exemplos (a Meta exige um exemplo de cada)</p>
        <table className="mt-1.5 w-full text-left text-sm">
          <tbody>
            {spec.vars.map((v, i) => (
              <tr key={v.key} className="border-t border-white/5">
                <td className="py-1.5 pr-3 font-mono text-slate-400">{`{{${i + 1}}}`}</td>
                <td className="py-1.5 pr-3 text-slate-300">{v.label}</td>
                <td className="py-1.5 text-white">{v.example}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-3 text-sm text-slate-400">
        Como o cliente lê: <span className="text-slate-200">{renderTemplateExample(spec)}</span>
      </p>

      {spec.button ? (
        <div className="mt-4 rounded-lg border border-white/10 p-3">
          <p className="text-sm text-slate-300">
            Botão <b className="text-white">Visitar site</b> (URL dinâmica), texto <b className="text-white">{spec.button.text}</b>. Em cada conta, o endereço fixo é o da própria loja e a variável é o final:
          </p>
          <ul className="mt-2 space-y-1.5">
            {stores.map((s) => {
              const url = templateButtonUrl(spec, s.baseUrl);
              return (
                <li key={s.slug} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="text-slate-400">{s.name}</span>
                  {url ? (
                    <span className="flex items-center gap-2">
                      <code className="break-all text-white">{url}</code>
                      <CopyButton text={url} label="Copiar" />
                    </span>
                  ) : (
                    <span className="text-amber-400">Sem endereço público definido</span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </article>
  );
}

/** Lista dos modelos de WhatsApp que o sistema usa, para o operador criar na Meta em cada conta de cliente. */
export function WhatsappTemplates({ configured, stores }: { configured: Record<string, boolean>; stores: TemplateStoreUrl[] }) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-base font-bold text-white">Modelos de mensagem (fora das 24 h)</h2>
        <p className="mt-1 text-sm text-slate-400">
          Crie estes modelos na conta WhatsApp Business de <b className="text-slate-200">cada cliente</b>, com os mesmos nomes. O nome da loja é variável: o &quot;do/da/de&quot; vem
          da frase que a loja define em Config → Bot &amp; IA (&quot;Como citar a loja nos modelos&quot;). Modelo aprovado não se edita: para mudar o texto, crie um novo com outro nome e troque a variável do servidor.
        </p>
      </div>
      {TEMPLATE_SPECS.map((spec) => (
        <Spec key={spec.key} spec={spec} configured={Boolean(configured[spec.envVar])} stores={stores} />
      ))}
      <article className={card}>
        <h3 className="font-bold text-white">Código de acesso (plataforma, um só para todas as lojas)</h3>
        <p className="mt-1 text-sm text-slate-400">
          Modelo de <b className="text-slate-200">Autenticação</b> com botão &quot;copiar código&quot;, só na conta do número da plataforma (Brasko Verificação). Nome em <code className="text-white">WHATSAPP_OTP_TEMPLATE</code>, idioma em{" "}
          <code className="text-white">WHATSAPP_OTP_TEMPLATE_LANG</code>. Não é criado por loja.
        </p>
      </article>
    </section>
  );
}
