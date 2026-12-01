"use client";

import { Loader2, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useState, useTransition } from "react";

import { setStoreOpenOverride, type AdminStoreStatus } from "@/actions/admin";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

import { setAdminStoreOpen, useAdminPolling } from "./admin-polling";

const REFRESH_MS = 60_000;
/** Maior espera aceita por um setTimeout (~24 dias); as trocas de horário ficam sempre a poucos dias. */
const MAX_TIMER_MS = 2_000_000_000;
/** Folga depois do instante de abrir/fechar, para o servidor já enxergar a mudança. */
const SWITCH_GRACE_MS = 2_000;

/** Controle global "Loja Aberta / Fechada" da topbar do admin, com o modo (Automático segue o horário; Manual é override). */
export function StoreStatusSwitch() {
  const [status, setStatus] = useState<AdminStoreStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [isPending, startTransition] = useTransition();

  const refresh = useCallback(async () => {
    try {
      /* GET leve (não Server Action): o polling nunca dispara POST. */
      const res = await fetch("/api/admin/store-status", { cache: "no-store" });
      const next = res.ok ? ((await res.json()) as AdminStoreStatus) : null;
      if (next) {
        setStatus(next);
        setAdminStoreOpen(next.isOpen);
      }
      setFailed(next === null);
    } catch {
      /* mantém o último estado conhecido */
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);
  /* Só com a aba visível; loja fechada e operador parado por 15 min: dorme até haver atividade. */
  useAdminPolling(refresh, REFRESH_MS);

  /*
   * Abertura/fechamento AUTOMÁTICOS: o servidor informa a hora da próxima mudança de estado e o painel agenda UMA
   * consulta exatamente para ela. Assim a loja vira "Aberta" às 09:00 mesmo com o operador parado (quando a consulta
   * periódica está dormindo para o banco descansar), e nada é consultado enquanto nada muda.
   */
  const nextChangeAt = status?.nextChangeAt ?? null;
  useEffect(() => {
    if (!nextChangeAt) return;
    const delay = Date.parse(nextChangeAt) - Date.now() + SWITCH_GRACE_MS;
    if (!Number.isFinite(delay)) return;
    const timer = setTimeout(() => void refresh(), Math.min(Math.max(delay, SWITCH_GRACE_MS), MAX_TIMER_MS));
    return () => clearTimeout(timer);
  }, [nextChangeAt, refresh]);

  function apply(isOpenOverride: boolean | null) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await setStoreOpenOverride({ isOpenOverride });
        if (!result.ok) setError(result.error);
        await refresh();
      } catch {
        setError("Falha ao atualizar a loja.");
      }
    });
  }

  if (!status) {
    // Nunca some da topbar: carregando mostra esqueleto; falhou, mostra "tentar de novo".
    return failed ? (
      <button
        type="button"
        onClick={() => void refresh()}
        className="inline-flex h-9 items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 text-sm font-bold text-amber-700 hover:bg-amber-100"
      >
        <RotateCcw className="h-4 w-4" /> Status da loja
      </button>
    ) : (
      <div className="h-9 w-44 animate-pulse rounded-full bg-slate-200" aria-hidden />
    );
  }

  const { isOpen } = status;

  return (
    <div className="flex shrink-0 items-center gap-2">
      <div
        className={cn(
          "flex shrink-0 items-center gap-2 rounded-full border px-3 py-1",
          isOpen ? "border-emerald-200 bg-emerald-50" : "border-red-200 bg-red-50",
        )}
      >
        {isPending ? (
          <Loader2 className="h-4 w-4 animate-spin text-slate-500" />
        ) : (
          <span className={cn("h-2.5 w-2.5 rounded-full", isOpen ? "bg-emerald-500" : "bg-red-500")} />
        )}
        <span className={cn("whitespace-nowrap text-sm font-extrabold", isOpen ? "text-emerald-700" : "text-red-700")}>
          {isOpen ? "Loja Aberta" : "Loja Fechada"}
        </span>
        <Switch
          aria-label={isOpen ? "Fechar a loja" : "Abrir a loja"}
          checked={isOpen}
          disabled={isPending}
          onCheckedChange={(checked) => apply(checked)}
          className={cn("origin-center", isOpen ? "data-[state=checked]:bg-emerald-500" : "bg-red-400")}
        />
      </div>

      <span
        className={cn(
          "hidden rounded-full border px-2.5 py-1 text-xs font-semibold sm:inline-flex",
          status.hasOverride ? "border-amber-200 bg-amber-50 text-amber-700" : "border-slate-200 bg-white text-slate-600",
        )}
      >
        {status.hasOverride ? "Manual" : "Automático"}
      </span>

      {status.hasOverride ? (
        <button
          type="button"
          onClick={() => apply(null)}
          disabled={isPending}
          title="Voltar a seguir o horário de funcionamento"
          className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">Voltar ao automático</span>
        </button>
      ) : null}
      {error ? <span className="text-xs text-red-600">{error}</span> : null}
    </div>
  );
}
