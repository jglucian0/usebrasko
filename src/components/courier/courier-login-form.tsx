"use client";

import { Eye, EyeOff, Loader2, Lock, Smartphone } from "lucide-react";
import { StoreAppIcon, type StoreLogoData } from "@/components/storefront/store-logo";
import { useActionState, useEffect, useState } from "react";

import { loginCourier } from "@/actions/courier";

const inputClass =
  "h-14 w-full rounded-xl border border-white/15 bg-white/5 pl-12 text-lg text-white placeholder:text-white/40 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/40 disabled:opacity-60";

export function CourierLoginForm({ store }: { store: StoreLogoData }) {
  const [result, formAction, isPending] = useActionState(loginCourier, null);
  const redirectTo = result && "redirectTo" in result ? result.redirectTo : null;
  const state = result && "redirectTo" in result ? null : result;
  const [show, setShow] = useState(false);

  // Navegação completa: a sessão acabou de ser criada e o app carrega do zero.
  useEffect(() => {
    if (redirectTo) window.location.assign(redirectTo);
  }, [redirectTo]);

  const phoneError = state?.fieldErrors?.phone?.[0];
  const passwordError = state?.fieldErrors?.password?.[0];
  const generalError = state && !state.fieldErrors ? state.error : null;

  return (
    <form action={formAction} className="w-full max-w-sm space-y-6">
      <div className="flex flex-col items-center gap-3 text-center">
        <StoreAppIcon store={store} defaultSrc="/entregador/icon-192.webp" />
        <h1 className="text-2xl font-extrabold">App do Entregador</h1>
        <p className="text-sm text-white/60">Entre com o seu celular e a senha que a loja passou.</p>
      </div>

      <label className="block space-y-1.5">
        <span className="text-sm font-semibold text-white/80">Celular (com DDD)</span>
        <span className="relative block">
          <Smartphone className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-white/40" />
          <input name="phone" type="tel" inputMode="numeric" autoComplete="username" required placeholder="(44) 99999-9999" className={`${inputClass} pr-3`} />
        </span>
        {phoneError ? <span className="block text-xs font-medium text-red-400">{phoneError}</span> : null}
      </label>

      <label className="block space-y-1.5">
        <span className="text-sm font-semibold text-white/80">Senha</span>
        <span className="relative block">
          <Lock className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-white/40" />
          <input name="password" type={show ? "text" : "password"} autoComplete="current-password" required className={`${inputClass} pr-14`} />
          <button
            type="button"
            onClick={() => setShow((v) => !v)}
            aria-label={show ? "Ocultar senha" : "Mostrar senha"}
            className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-white/60 hover:bg-white/10"
          >
            {show ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
          </button>
        </span>
        {passwordError ? <span className="block text-xs font-medium text-red-400">{passwordError}</span> : null}
      </label>

      {generalError ? (
        <p role="alert" className="rounded-xl border border-red-400/40 bg-red-500/10 p-3 text-sm text-red-200">
          {generalError}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={isPending}
        className="flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-[#F59E0B] text-lg font-bold text-[#0A2540] disabled:opacity-60"
      >
        {isPending ? <Loader2 className="h-5 w-5 animate-spin" /> : null}
        Entrar
      </button>
    </form>
  );
}
