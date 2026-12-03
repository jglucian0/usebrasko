"use client";

import { Loader2, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { runHealthCheckAction } from "@/actions/super-admin";

/** Testa agora os tokens da Meta e a impressão (o automático roda de hora em hora). */
export function HealthCheckButton() {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const run = () => {
    setMessage(null);
    startTransition(async () => {
      const result = await runHealthCheckAction();
      setMessage(result.ok ? `${result.data.tested} token(s) testado(s), ${result.data.refused} recusado(s).` : result.error);
      router.refresh();
    });
  };

  return (
    <div className="flex items-center gap-3">
      {message ? <span role="status" className="text-xs text-slate-400">{message}</span> : null}
      <button type="button" onClick={run} disabled={pending} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-sm font-semibold text-slate-200 hover:bg-white/10 disabled:opacity-50">
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Testar agora
      </button>
    </div>
  );
}
