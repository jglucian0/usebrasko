"use client";

import { AlertCircle, Loader2 } from "lucide-react";
import { useActionState, useEffect } from "react";

import { loginSuperAdmin } from "@/actions/super-admin";
import { PlatformMark } from "@/components/admin/platform-mark";

const inputClass =
  "h-12 w-full rounded-xl border border-white/10 bg-white/5 px-3 text-base text-white placeholder:text-slate-500 focus:border-[#FF5A1F] focus:outline-none focus:ring-2 focus:ring-[#FF5A1F]/40";

/** Entrada do operador da plataforma (separada do login dos lojistas). */
export function SuperAdminLoginForm({ configured }: { configured: boolean }) {
  const [result, formAction, isPending] = useActionState(loginSuperAdmin, null);
  const error = result && "error" in result ? result.error : null;
  const redirectTo = result && "redirectTo" in result ? result.redirectTo : null;
  useEffect(() => {
    if (redirectTo) window.location.assign(redirectTo);
  }, [redirectTo]);

  return (
    <form action={formAction} className="w-full max-w-sm space-y-5 rounded-2xl border border-white/10 bg-[#1B1F24] p-8 text-white shadow-2xl">
      <div className="flex flex-col items-center gap-2 text-center">
        <PlatformMark className="h-8" />
        <span className="rounded-full bg-[#FF5A1F]/15 px-3 py-1 text-[11px] font-extrabold uppercase tracking-widest text-[#FF5A1F]">Operador da plataforma</span>
      </div>

      {!configured ? (
        <p role="alert" className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-200">
          Área não configurada: defina SUPER_ADMIN_USERS no ambiente (gere cada entrada com npm run super-admin:hash).
        </p>
      ) : null}

      <label className="block space-y-1.5">
        <span className="text-sm font-semibold text-slate-300">E-mail</span>
        <input name="email" type="email" autoComplete="username" required autoFocus className={inputClass} />
      </label>
      <label className="block space-y-1.5">
        <span className="text-sm font-semibold text-slate-300">Chave de acesso</span>
        <input name="password" type="password" autoComplete="current-password" required className={inputClass} />
      </label>

      <label className="block space-y-1.5">
        <span className="text-sm font-semibold text-slate-300">Código do autenticador</span>
        <input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} placeholder="Em branco no primeiro acesso" className={inputClass} />
      </label>

      {error ? (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      <button
        type="submit"
        disabled={isPending || !configured}
        className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#FF5A1F] text-base font-extrabold text-white transition hover:bg-[#E04812] disabled:opacity-60"
      >
        {isPending ? <Loader2 className="h-5 w-5 animate-spin" /> : null}
        {isPending ? "Entrando…" : "Entrar"}
      </button>
    </form>
  );
}
