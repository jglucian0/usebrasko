"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";

import { saveModulesAction } from "@/actions/modules-admin";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { MODULE_LABELS, type ModuleKey, type StoreModules } from "@/core/store/modules";

import { isFormDirty } from "./sticky-save-bar";
import { Toast, type ToastState } from "./toast";
import { useRunAction } from "./use-run-action";

const ORDER: ModuleKey[] = ["dineIn", "marketing", "erpFinance"];

/** Módulos & Recursos: o que aparece no menu lateral. O núcleo (pedidos, cardápio, despacho, clientes, frete, financeiro básico) está sempre ligado. */
export function ModulesForm({ modules }: { modules: StoreModules }) {
  const router = useRouter();
  const { run, isPending, error } = useRunAction();
  const [toast, setToast] = useState<ToastState>(null);
  const dismiss = useCallback(() => setToast(null), []);
  const [saved, setSaved] = useState(modules);
  const [form, setForm] = useState(modules);
  const dirty = isFormDirty(form, saved);

  function save() {
    run(
      () => saveModulesAction(form),
      (data) => {
        setSaved(data);
        setToast({ kind: "success", message: "Módulos atualizados." });
        router.refresh();
      },
    );
  }

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
      <Toast toast={toast} onDismiss={dismiss} />
      <div>
        <h2 className="text-base font-extrabold text-slate-900">Módulos & Recursos</h2>
        <p className="mt-0.5 text-sm text-slate-500">
          Ligue só o que sua loja usa: o menu lateral mostra apenas os módulos ligados. Nada é apagado ao desligar, e os dados voltam ao religar.
        </p>
      </div>
      <div className="space-y-3">
        {ORDER.map((key) => (
          <div key={key} className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 p-3">
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900">{MODULE_LABELS[key].title}</p>
              <p className="text-xs text-slate-500">{MODULE_LABELS[key].description}</p>
            </div>
            <Switch aria-label={MODULE_LABELS[key].title} checked={form[key]} onCheckedChange={(v) => setForm((f) => ({ ...f, [key]: v }))} />
          </div>
        ))}
      </div>
      {error ? (
        <p role="alert" className="text-sm font-semibold text-red-600">
          {error}
        </p>
      ) : null}
      <Button type="button" onClick={save} disabled={isPending || !dirty}>
        {isPending ? "Salvando…" : "Salvar módulos"}
      </Button>
    </section>
  );
}
