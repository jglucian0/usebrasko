"use client";

import { BookOpen, Loader2, Plus, Trash2 } from "lucide-react";
import { useCallback, useState } from "react";

import { saveBotKnowledge } from "@/actions/admin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  KNOWLEDGE_SUGGESTIONS,
  MAX_ANSWER,
  MAX_KNOWLEDGE_ENTRIES,
  MAX_TITLE,
  type KnowledgeEntry,
} from "@/core/store/bot-knowledge";

import { FormField } from "./form-field";
import { Toast, type ToastState } from "./toast";
import { useRunAction } from "./use-run-action";

const inputCls = "border-slate-300 bg-white text-slate-900";
const textareaCls =
  "min-h-24 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand disabled:opacity-60";

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().slice(0, 12) : String(Date.now()));

/** Base de conhecimento da Malu: o dono escreve as respostas oficiais da casa para dúvidas que o cardápio não cobre. */
export function BotKnowledgeForm({ entries }: { entries: KnowledgeEntry[] }) {
  const { run, isPending, error } = useRunAction();
  const [toast, setToast] = useState<ToastState>(null);
  const dismiss = useCallback(() => setToast(null), []);
  const [list, setList] = useState<KnowledgeEntry[]>(entries);

  const add = (title = "") => setList((prev) => [...prev, { id: newId(), title, answer: "", enabled: true }]);
  const update = (id: string, patch: Partial<KnowledgeEntry>) =>
    setList((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  const remove = (id: string) => setList((prev) => prev.filter((e) => e.id !== id));

  const unused = KNOWLEDGE_SUGGESTIONS.filter((s) => !list.some((e) => e.title === s));
  const full = list.length >= MAX_KNOWLEDGE_ENTRIES;

  function handleSave() {
    run(
      () => saveBotKnowledge(list.map((e) => ({ ...e, title: e.title.trim(), answer: e.answer.trim() }))),
      () => setToast({ kind: "success", message: "Base de conhecimento da Malu salva." }),
    );
  }

  return (
    <section className="space-y-5 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <Toast toast={toast} onDismiss={dismiss} />
      <div>
        <h2 className="flex items-center gap-2 font-bold text-slate-900">
          <BookOpen className="h-5 w-5 text-slate-400" /> Base de conhecimento da Malu
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Escreva aqui as respostas oficiais da casa para o que o cardápio e as regras da loja não cobrem. A Malu usa só o que
          está escrito: se perguntarem algo que não está aqui, ela confirma com a equipe em vez de inventar. Horário, frete,
          pedido mínimo, pagamento online e fidelidade ela já sabe sozinha.
        </p>
      </div>

      {unused.length > 0 && !full ? (
        <div className="flex flex-wrap gap-2">
          <span className="self-center text-xs font-medium text-slate-500">Atalhos:</span>
          {unused.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => add(s)}
              className="rounded-full border border-slate-200 px-3 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
            >
              + {s}
            </button>
          ))}
        </div>
      ) : null}

      {list.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-sm text-slate-500">
          Nenhuma informação ainda. Use um atalho acima ou crie a primeira.
        </p>
      ) : (
        <ul className="space-y-4">
          {list.map((e) => (
            <li key={e.id} className="space-y-3 rounded-xl border border-slate-200/80 p-4">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <FormField label="Pergunta ou assunto">
                    <Input
                      className={inputCls}
                      value={e.title}
                      maxLength={MAX_TITLE}
                      placeholder="Ex.: Aceitam vale-refeição?"
                      onChange={(ev) => update(e.id, { title: ev.target.value })}
                    />
                  </FormField>
                </div>
                <div className="flex items-center gap-2 pt-7">
                  <Switch aria-label="Usar esta informação" checked={e.enabled} onCheckedChange={(v) => update(e.id, { enabled: v })} />
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9 text-rose-600"
                    aria-label="Excluir informação"
                    onClick={() => remove(e.id)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <FormField label="Resposta da casa" hint={`${e.answer.length}/${MAX_ANSWER} caracteres`}>
                <textarea
                  className={textareaCls}
                  value={e.answer}
                  maxLength={MAX_ANSWER}
                  disabled={!e.enabled}
                  placeholder="Escreva como se estivesse explicando ao cliente. A Malu ajusta o tom."
                  onChange={(ev) => update(e.id, { answer: ev.target.value })}
                />
              </FormField>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="outline" className="border-slate-200 text-slate-700" onClick={() => add()} disabled={full}>
          <Plus className="h-4 w-4" /> Nova informação
        </Button>
        <div className="flex items-center gap-3">
          {error ? <p className="text-sm font-medium text-red-600">{error}</p> : null}
          <Button onClick={handleSave} disabled={isPending}>
            {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Salvar base de conhecimento
          </Button>
        </div>
      </div>
    </section>
  );
}
