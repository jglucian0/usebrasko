"use client";

import { useCallback, useEffect, useState } from "react";

import { Toast, type ToastState } from "./toast";

/** Aviso global do painel (canto inferior direito): qualquer tela chama `showAdminToast` e o `AdminToaster` do shell mostra. */
type Listener = (toast: NonNullable<ToastState>) => void;
const listeners = new Set<Listener>();

export function showAdminToast(message: string, kind: "success" | "error" = "success") {
  listeners.forEach((listener) => listener({ kind, message }));
}

export function AdminToaster() {
  const [toast, setToast] = useState<ToastState>(null);
  useEffect(() => {
    const listener: Listener = (next) => setToast(next);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  const dismiss = useCallback(() => setToast(null), []);
  return <Toast toast={toast} onDismiss={dismiss} />;
}
