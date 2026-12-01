"use client";

import { CheckCircle2, XCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { dismissToast, enqueueToast, TOAST_DURATION_MS, type ToastItem, type ToastKind } from "@/core/admin/toast-queue";

/**
 * Aviso global do painel (canto inferior direito). Qualquer tela chama `showAdminToast` e o `AdminToaster` do shell
 * mostra numa FILA: os avisos ficam empilhados (nunca um sobre o outro) e o "Alteração salva." genérico some quando a
 * tela já mostrou uma mensagem mais específica da mesma ação.
 */
type Listener = (toast: { kind: ToastKind; message: string }) => void;
const listeners = new Set<Listener>();

export function showAdminToast(message: string, kind: ToastKind = "success") {
  listeners.forEach((listener) => listener({ kind, message }));
}

/** Há um AdminToaster montado? As telas só desenham o próprio aviso quando não há (ex.: fora do shell). */
export function hasAdminToaster(): boolean {
  return listeners.size > 0;
}

let nextId = 1;

function ToastCard({ item, onDismiss }: { item: ToastItem; onDismiss: (id: number) => void }) {
  useEffect(() => {
    const timer = setTimeout(() => onDismiss(item.id), TOAST_DURATION_MS);
    return () => clearTimeout(timer);
  }, [item.id, onDismiss]);

  const ok = item.kind === "success";
  return (
    <div
      role="status"
      aria-live="polite"
      className={`pointer-events-auto flex max-w-sm items-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold shadow-lg ${
        ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-700"
      }`}
    >
      {ok ? <CheckCircle2 className="h-5 w-5 shrink-0" /> : <XCircle className="h-5 w-5 shrink-0" />}
      {item.message}
    </div>
  );
}

export function AdminToaster() {
  const [queue, setQueue] = useState<ToastItem[]>([]);
  useEffect(() => {
    const listener: Listener = (incoming) => setQueue((current) => enqueueToast(current, incoming, Date.now(), nextId++));
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  const dismiss = useCallback((id: number) => setQueue((current) => dismissToast(current, id)), []);

  if (queue.length === 0) return null;
  return (
    <div data-testid="toast-stack" className="pointer-events-none fixed bottom-4 right-4 z-50 flex flex-col items-end gap-2">
      {queue.map((item) => (
        <ToastCard key={item.id} item={item} onDismiss={dismiss} />
      ))}
    </div>
  );
}
