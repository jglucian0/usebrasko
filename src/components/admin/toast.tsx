"use client";

import { CheckCircle2, XCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { hasAdminToaster, showAdminToast } from "./admin-toaster";

export type ToastState = { kind: "success" | "error"; message: string } | null;

/**
 * Aviso de uma tela. Dentro do painel ele é ENCAMINHADO para a fila global (`AdminToaster`), então vários avisos nunca
 * se sobrepõem e a tela não desenha nada. Só se não houver fila montada (tela fora do shell) é que ele se desenha
 * sozinho, como antes. A decisão é tomada no efeito (nunca no desenho), então não há aviso duplicado nem piscada.
 */
export function Toast({ toast, onDismiss }: { toast: ToastState; onDismiss: () => void }) {
  /* Cada aviso é encaminhado UMA vez, mesmo que a tela passe um onDismiss novo a cada renderização. */
  const forwarded = useRef<ToastState>(null);
  const [standalone, setStandalone] = useState(false);

  useEffect(() => {
    if (!toast) {
      forwarded.current = null;
      setStandalone(false);
      return;
    }
    if (hasAdminToaster()) {
      setStandalone(false);
      if (forwarded.current === toast) return;
      forwarded.current = toast;
      showAdminToast(toast.message, toast.kind);
      onDismiss(); // o aviso já está na fila global; limpa o estado local
      return;
    }
    setStandalone(true);
    const t = setTimeout(onDismiss, 4000);
    return () => clearTimeout(t);
  }, [toast, onDismiss]);

  if (!toast || !standalone) return null;
  const ok = toast.kind === "success";
  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-4 right-4 z-50 flex max-w-sm items-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold shadow-lg ${
        ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-700"
      }`}
    >
      {ok ? <CheckCircle2 className="h-5 w-5 shrink-0" /> : <XCircle className="h-5 w-5 shrink-0" />}
      {toast.message}
    </div>
  );
}
