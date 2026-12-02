"use client";

import { Loader2, Smile } from "lucide-react";
import { useCallback, useState } from "react";

import { saveBotPersona } from "@/actions/bot-persona-admin";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  EMOJI_OPTIONS,
  MAX_ADVANCED_FIELD,
  STYLE_OPTIONS,
  TONE_OPTIONS,
  type BotPersona,
} from "@/core/store/bot-persona";

import { FormField } from "./form-field";
import { Toast, type ToastState } from "./toast";
import { useRunAction } from "./use-run-action";

const selectCls =
  "h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand sm:w-72";
const textareaCls =
  "min-h-24 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand";

type Option<T extends string> = { value: T; label: string; hint: string };

function Row<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  const current = options.find((o) => o.value === value);
  return (
    <div className="flex flex-col gap-2 border-b border-slate-100 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-slate-900">{label}</p>
        {current ? <p className="mt-0.5 text-xs text-slate-500">{current.hint}</p> : null}
      </div>
      <select aria-label={label} className={selectCls} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

const ADVANCED_FIELDS = [
  {
    key: "traits",
    label: "Características",
    placeholder: "Ex.: simpática e paciente, fala de um jeito leve, como uma amiga que trabalha na casa.",
    hint: "Quem o atendente é: o jeito dele de ser e de falar com o cliente.",
  },
  {
    key: "quirks",
    label: "Vícios de linguagem",
    placeholder: 'Ex.: fala "uai" e "só", chama o cliente de "você" e nunca de "senhor".',
    hint: "Palavras e expressões que ele solta de vez em quando, sem forçar.",
  },
  {
    key: "humor",
    label: "Humor",
    placeholder: "Ex.: faz trocadilhos leves com os nomes dos lanches e não brinca com reclamações.",
    hint: "Se e como ele brinca. Nunca à custa do cliente: brincadeira ofensiva é descartada.",
  },
  {
    key: "principles",
    label: "Princípios",
    placeholder: "Ex.: agradece a preferência e trata reclamação com calma, sem discutir.",
    hint: "O que guia o jeito de atender. Regras e informações da loja vão na Base de conhecimento.",
  },
] as const;

/** Personalidade da atendente: só muda o JEITO de falar; preço, escopo e pedido pelo cardápio seguem as regras fixas. */
export function BotPersonaForm({ persona }: { persona: BotPersona }) {
  const { run, isPending, error } = useRunAction();
  const [toast, setToast] = useState<ToastState>(null);
  const dismiss = useCallback(() => setToast(null), []);
  const [value, setValue] = useState<BotPersona>(persona);

  const setAdvanced = (patch: Partial<BotPersona["advanced"]>) => setValue((v) => ({ ...v, advanced: { ...v.advanced, ...patch } }));

  function handleSave() {
    run(
      () => saveBotPersona(value),
      () => setToast({ kind: "success", message: "Personalidade salva." }),
    );
  }

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <Toast toast={toast} onDismiss={dismiss} />
      <div>
        <h2 className="flex items-center gap-2 font-bold text-slate-900">
          <Smile className="h-5 w-5 text-slate-400" /> Personalidade
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          O jeito do atendente: como ele responde e que tom usa. Isso muda só a forma de falar: preços, regras da loja e o pedido
          pelo cardápio digital continuam sempre iguais.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200/80 px-4">
        <Row label="Estilo de resposta" options={STYLE_OPTIONS} value={value.style} onChange={(style) => setValue((v) => ({ ...v, style }))} />
        <Row label="Tom" options={TONE_OPTIONS} value={value.tone} onChange={(tone) => setValue((v) => ({ ...v, tone }))} />
        <Row label="Emojis nas mensagens" options={EMOJI_OPTIONS} value={value.emojis} onChange={(emojis) => setValue((v) => ({ ...v, emojis }))} />

        <div className="py-4">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900">Usar personalidade avançada</p>
              <p className="mt-0.5 text-xs text-slate-500">Descreva o jeito do atendente com as suas palavras</p>
            </div>
            <Switch
              aria-label="Usar personalidade avançada"
              checked={value.advanced.enabled}
              onCheckedChange={(enabled) => setAdvanced({ enabled })}
            />
          </div>
          {value.advanced.enabled ? (
            <div className="mt-4 grid items-start gap-4 sm:grid-cols-2">
              {ADVANCED_FIELDS.map((f) => (
                <FormField key={f.key} label={f.label} hint={`${f.hint} (${value.advanced[f.key].length}/${MAX_ADVANCED_FIELD})`}>
                  <textarea
                    className={textareaCls}
                    value={value.advanced[f.key]}
                    maxLength={MAX_ADVANCED_FIELD}
                    placeholder={f.placeholder}
                    onChange={(e) => setAdvanced({ [f.key]: e.target.value })}
                  />
                </FormField>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3">
        {error ? <p className="text-sm font-medium text-red-600">{error}</p> : null}
        <Button onClick={handleSave} disabled={isPending}>
          {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Salvar personalidade
        </Button>
      </div>
    </section>
  );
}
