"use client";

import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";

/** Compara o estado atual do formulário com o salvo (valores simples, JSON-serializáveis). */
export function isFormDirty(current: unknown, saved: unknown): boolean {
  return JSON.stringify(current) !== JSON.stringify(saved);
}

/**
 * Barra fixa na base da tela que aparece sozinha quando há alterações não salvas.
 * O salvamento continua sendo o handler original do formulário (`onSave`); aqui só muda onde o botão fica.
 */
export function StickySaveBar({
  isDirty,
  isPending,
  error,
  onDiscard,
  onSave,
  saveLabel = "Salvar alterações",
  message = "Você tem alterações não salvas",
}: {
  isDirty: boolean;
  isPending: boolean;
  error?: string | null;
  onDiscard: () => void;
  onSave: () => void;
  saveLabel?: string;
  /** Texto do aviso (ex.: indicar de qual aba são as alterações). */
  message?: string;
}) {
  if (!isDirty && !isPending && !error) return null;

  return (
    <div
      role="region"
      aria-label="Alterações não salvas"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/80 bg-white/95 shadow-[0_-4px_16px_rgba(15,23,42,0.08)] backdrop-blur lg:left-60"
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <div className="min-w-0">
          {error ? (
            <p role="alert" className="text-sm font-medium text-red-600">
              {error}
            </p>
          ) : (
            <p className="flex items-center gap-2 text-sm font-medium text-slate-700">
              <span className="h-2 w-2 rounded-full bg-[#F59E0B]" aria-hidden />
              {message}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="outline" size="md" className="border-slate-300 text-slate-700" onClick={onDiscard} disabled={isPending}>
            Descartar
          </Button>
          <Button size="md" onClick={onSave} disabled={isPending}>
            {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {saveLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
