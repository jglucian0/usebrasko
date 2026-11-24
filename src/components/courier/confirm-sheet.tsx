"use client";

import type { ReactNode } from "react";
import { useEffect } from "react";

/** Bottom sheet de confirmação rápida (Devolver / Não consegui entregar). Toque fora ou Esc fecha. */
export function ConfirmSheet({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/60" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="mx-auto w-full max-w-md space-y-3 rounded-t-3xl border border-white/10 bg-[#0d1d3a] p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]"
      >
        <div className="mx-auto h-1.5 w-10 rounded-full bg-white/20" />
        <p className="text-base font-extrabold">{title}</p>
        {children}
      </div>
    </div>
  );
}
