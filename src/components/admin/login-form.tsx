"use client";

import { AlertCircle, Eye, EyeOff, Loader2, Lock, Mail } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useActionState, useEffect, useState } from "react";

import { loginAdmin } from "@/actions/auth";

import { PlatformMark } from "./platform-mark";

const inputClass =
  "h-12 w-full rounded-xl border border-slate-300 bg-white pl-11 text-base text-slate-900 placeholder:text-slate-400 focus:border-[#FF5A1F] focus:outline-none focus:ring-2 focus:ring-[#FF5A1F]/40 disabled:opacity-60";

/**
 * `brandName`: loja de marca própria (mostra o logo dela); nulo = marca da plataforma.
 * `storeName`: loja identificada pelo endereço (só ela entra aqui); aparece numa tag discreta.
 */
export function LoginForm({ brandName, storeName = null }: { brandName: string | null; storeName?: string | null }) {
  const [result, formAction, isPending] = useActionState(loginAdmin, null);
  const state = result && "redirectTo" in result ? null : result;
  const redirectTo = result && "redirectTo" in result ? result.redirectTo : null;
  // Navegação completa (não SPA): a sessão acabou de ser criada e o painel carrega do zero.
  useEffect(() => {
    if (redirectTo) window.location.assign(redirectTo);
  }, [redirectTo]);
  const [showPassword, setShowPassword] = useState(false);

  const emailError = state?.fieldErrors?.email?.[0];
  const passwordError = state?.fieldErrors?.password?.[0];
  const generalError = state && !state.fieldErrors ? state.error : null;
  const blocked = generalError ? /bloquead|muitas|tentativas/i.test(generalError) : false;

  return (
    <form action={formAction} className="w-full max-w-md space-y-6 rounded-2xl bg-white p-8 text-slate-900 shadow-2xl">
      <div className="flex flex-col items-center gap-3 text-center">
        {/* O logo é branco: assenta sobre uma placa navy dentro do card branco. */}
        <div className="rounded-xl bg-[#121417] px-5 py-3">
          {brandName ? (
            <Image
              src="/logo_passaporteburguer_nav.webp"
              alt={brandName}
              width={168}
              height={45}
              priority
              className="h-10 w-auto"
            />
          ) : (
            <PlatformMark />
          )}
        </div>
        <span className="rounded-full bg-[#FF5A1F]/10 px-3 py-1 text-[11px] font-extrabold uppercase tracking-widest text-[#E04812]">
          Painel Operacional
        </span>
        {brandName ? null : <p className="text-xs font-medium text-slate-400">Do pedido ao lucro</p>}
        {storeName ? (
          <span data-testid="login-store-tag" className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-600">
            Acessando: {storeName}
          </span>
        ) : null}
        <p className="text-sm text-slate-500">Acesse com seu usuário da loja.</p>
      </div>

      <div className="space-y-4">
        <label className="block space-y-1.5">
          <span className="text-sm font-semibold text-slate-700">E-mail</span>
          <span className="relative block">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
            <input
              name="email"
              type="email"
              autoComplete="username"
              required
              autoFocus
              placeholder="voce@sualoja.com.br"
              className={inputClass + " pr-3"}
              aria-invalid={emailError ? true : undefined}
            />
          </span>
          {emailError ? <span className="block text-xs font-medium text-red-600">{emailError}</span> : null}
        </label>

        <label className="block space-y-1.5">
          <span className="text-sm font-semibold text-slate-700">Senha</span>
          <span className="relative block">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
            <input
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
              className={inputClass + " pr-28"}
              aria-invalid={passwordError ? true : undefined}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-pressed={showPassword}
              className="absolute right-2 top-1/2 inline-flex h-8 -translate-y-1/2 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              {showPassword ? "Ocultar senha" : "Mostrar senha"}
            </button>
          </span>
          {passwordError ? <span className="block text-xs font-medium text-red-600">{passwordError}</span> : null}
          <Link href="/admin/recuperar-senha" className="inline-block pt-1 text-xs font-semibold text-slate-500 hover:text-slate-800">
            Esqueci minha senha
          </Link>
        </label>
      </div>

      {generalError ? (
        <div
          role="alert"
          className={
            "flex items-start gap-2 rounded-xl border p-3 text-sm font-medium " +
            (blocked ? "border-amber-300 bg-amber-50 text-amber-900" : "border-red-200 bg-red-50 text-red-700")
          }
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{generalError}</span>
        </div>
      ) : null}

      <button
        type="submit"
        disabled={isPending}
        className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#FF5A1F] text-base font-extrabold text-white transition hover:bg-[#E04812] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#121417] disabled:opacity-60"
      >
        {isPending ? <Loader2 className="h-5 w-5 animate-spin" /> : null}
        {isPending ? "Entrando…" : "Entrar"}
      </button>
    </form>
  );
}
