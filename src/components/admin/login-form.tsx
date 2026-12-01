"use client";

import { AlertCircle, Eye, EyeOff, Loader2 } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";

import { loginAdmin } from "@/actions/auth";
import { loginFeedback, NETWORK_ERROR_TEXT, shouldShowStoreBadge, storeInitial } from "@/core/auth/login-feedback";

const inputClass =
  "h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900 placeholder:text-slate-400 focus:border-[#FF5A1F] focus:outline-none focus:ring-2 focus:ring-[#FF5A1F]/20 read-only:opacity-70";

/**
 * Login do painel. Os campos são CONTROLADOS e o envio não usa `action` do formulário: o React 19 limpa o formulário
 * depois de uma ação, e quem errava a senha perdia o e-mail. Aqui o erro nunca apaga o que foi digitado.
 *
 * `brandName`: loja de marca própria (mostra o logo dela); nulo = marca da plataforma.
 * `storeName`: loja identificada pelo endereço (só ela entra aqui); nulo no login unificado (app.).
 */
export function LoginForm({ brandName, storeName = null }: { brandName: string | null; storeName?: string | null }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [redirecting, setRedirecting] = useState(false);
  const [pending, startTransition] = useTransition();
  /* Cada erro incrementa o contador: o foco volta à senha mesmo quando o texto do erro é igual ao anterior. */
  const [focusTick, setFocusTick] = useState(0);
  const passwordRef = useRef<HTMLInputElement>(null);

  const isSubmitting = pending || redirecting;
  const blocked = error ? /bloquead|muitas|tentativas|desativad/i.test(error) : false;

  useEffect(() => {
    if (focusTick === 0) return;
    passwordRef.current?.focus();
    passwordRef.current?.select();
  }, [focusTick]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return; // duplo clique ou Enter repetido: uma requisição só (o Neon pode estar acordando)
    setError(null);
    setFieldErrors({});

    const data = new FormData();
    data.set("email", email);
    data.set("password", password);

    startTransition(async () => {
      try {
        const result = await loginAdmin(null, data);
        if (result && "redirectTo" in result) {
          setRedirecting(true);
          // Navegação completa (não SPA): a sessão acabou de ser criada e o painel carrega do zero.
          window.location.assign(result.redirectTo);
          return;
        }
        if (result?.fieldErrors) {
          setFieldErrors({ email: result.fieldErrors.email?.[0], password: result.fieldErrors.password?.[0] });
          return;
        }
        const feedback = loginFeedback(result?.error);
        setError(feedback.text);
        if (feedback.focus === "password") setFocusTick((n) => n + 1);
      } catch {
        setError(NETWORK_ERROR_TEXT);
        setFocusTick((n) => n + 1);
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="w-full max-w-[400px] space-y-5 rounded-2xl bg-white p-6 text-slate-900 shadow-2xl sm:p-8">
      <div className="flex flex-col items-center gap-3 text-center">
        {brandName ? (
          /* O logo da loja de marca própria é branco: assenta sobre uma placa escura. */
          <div className="rounded-xl bg-[#121417] px-5 py-3">
            <Image src="/logo_passaporteburguer_nav.webp" alt={brandName} width={168} height={45} priority className="h-10 w-auto" />
          </div>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src="/brasko/brasko-horizontal-principal.webp" alt="Brasko" width={2400} height={487} className="h-9 w-auto" />
        )}

        {shouldShowStoreBadge(storeName) ? (
          <span
            data-testid="login-store-tag"
            className="inline-flex max-w-full items-center gap-2 rounded-full border border-slate-200 bg-slate-50 py-1 pl-1 pr-3 text-xs font-semibold text-slate-600"
          >
            <span aria-hidden className="flex h-5 w-5 items-center justify-center rounded-full bg-[#FF5A1F] text-[10px] font-extrabold text-white">
              {storeInitial(storeName)}
            </span>
            <span className="truncate">Acessando: {storeName}</span>
          </span>
        ) : null}

        <div className="space-y-1">
          <h1 className="text-xl font-extrabold text-slate-900">Acesse sua operação</h1>
          <p className="text-sm text-slate-500">Entre com o e-mail e senha da sua loja</p>
        </div>
      </div>

      <div className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="login-email" className="block text-sm font-semibold text-slate-700">
            E-mail
          </label>
          <input
            id="login-email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            required
            autoFocus
            placeholder="voce@sualoja.com.br"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            readOnly={isSubmitting}
            aria-invalid={fieldErrors.email ? true : undefined}
            className={inputClass}
          />
          {fieldErrors.email ? <p className="text-xs font-medium text-red-600">{fieldErrors.email}</p> : null}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="login-password" className="block text-sm font-semibold text-slate-700">
              Senha
            </label>
            <Link href="/admin/recuperar-senha" className="text-xs font-semibold text-slate-500 hover:text-slate-800">
              Esqueci minha senha?
            </Link>
          </div>
          <div className="relative">
            <input
              id="login-password"
              ref={passwordRef}
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              readOnly={isSubmitting}
              aria-invalid={fieldErrors.password || error ? true : undefined}
              aria-describedby={error ? "login-error" : undefined}
              className={`${inputClass} pr-11`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label="Mostrar ou ocultar senha"
              aria-pressed={showPassword}
              className="absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {fieldErrors.password ? <p className="text-xs font-medium text-red-600">{fieldErrors.password}</p> : null}
        </div>
      </div>

      {error ? (
        <div
          id="login-error"
          role="alert"
          className={
            "flex items-start gap-2 rounded-xl border p-3 text-sm font-medium " +
            (blocked ? "border-amber-300 bg-amber-50 text-amber-900" : "border-red-200 bg-red-50 text-red-700")
          }
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      <button
        type="submit"
        disabled={isSubmitting}
        aria-busy={isSubmitting}
        className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#FF5A1F] text-base font-bold text-white transition hover:bg-[#E04812] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#121417] focus-visible:ring-offset-2 disabled:opacity-70"
      >
        {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
        {isSubmitting ? "Entrando..." : "Entrar"}
      </button>
    </form>
  );
}
