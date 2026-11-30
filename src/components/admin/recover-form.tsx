"use client";

import { AlertCircle, CheckCircle2, KeyRound, Loader2, Lock, Mail } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";

import { confirmAdminReset, requestAdminReset, type RecoverState } from "@/actions/auth";

import { PlatformMark } from "./platform-mark";

const inputClass =
  "h-12 w-full rounded-xl border border-slate-300 bg-white pl-11 pr-3 text-base text-slate-900 placeholder:text-slate-400 focus:border-[#071329] focus:outline-none focus:ring-2 focus:ring-brand/60 disabled:opacity-60";
const buttonClass =
  "inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand text-base font-extrabold text-[#071329] transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#071329] disabled:opacity-60";

const INITIAL: RecoverState = { step: "REQUEST", email: "" };

/** Recuperação de senha do painel: SEMPRE com a marca da Brasko, em qualquer loja. */
export function RecoverForm() {
  const [requested, requestAction, requesting] = useActionState(requestAdminReset, INITIAL);
  const [confirmed, confirmAction, confirming] = useActionState(confirmAdminReset, INITIAL);

  const done = confirmed.step === "DONE";
  const confirmStep = !done && requested.step === "CONFIRM";
  const email = confirmed.email || requested.email;

  return (
    <div className="w-full max-w-md space-y-6 rounded-2xl bg-white p-8 text-slate-900 shadow-2xl">
      <div className="flex flex-col items-center gap-3 text-center">
        <div className="rounded-xl bg-[#071329] px-5 py-3">
          <PlatformMark />
        </div>
        <span className="rounded-full bg-amber-100 px-3 py-1 text-[11px] font-extrabold uppercase tracking-widest text-amber-800">
          Recuperar senha
        </span>
      </div>

      {done ? (
        <div className="space-y-4 text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
          <p className="text-sm text-slate-600">Senha alterada. Entre com a nova senha.</p>
          <Link href="/admin/login" className={buttonClass}>
            Ir para o login
          </Link>
        </div>
      ) : confirmStep ? (
        <form action={confirmAction} className="space-y-4">
          <p className="text-sm text-slate-600">
            Se <strong className="break-all">{email}</strong> tem acesso ao painel, enviamos um código de 6 dígitos para esse e-mail. Ele vale por 15 minutos.
          </p>
          <input type="hidden" name="email" value={email} />
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold text-slate-700">Código</span>
            <span className="relative block">
              <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
              <input
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={7}
                required
                autoFocus
                placeholder="000000"
                className={inputClass + " font-mono tracking-[0.3em]"}
              />
            </span>
            {confirmed.fieldErrors?.code?.[0] ? <span className="block text-xs font-medium text-red-600">{confirmed.fieldErrors.code[0]}</span> : null}
          </label>
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold text-slate-700">Nova senha</span>
            <span className="relative block">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
              <input name="password" type="password" autoComplete="new-password" minLength={8} required className={inputClass} />
            </span>
            <span className="block text-xs text-slate-500">No mínimo 8 caracteres.</span>
            {confirmed.fieldErrors?.password?.[0] ? <span className="block text-xs font-medium text-red-600">{confirmed.fieldErrors.password[0]}</span> : null}
          </label>
          {confirmed.error ? <ErrorBox message={confirmed.error} /> : null}
          <button type="submit" disabled={confirming} className={buttonClass}>
            {confirming ? <Loader2 className="h-5 w-5 animate-spin" /> : null}
            {confirming ? "Salvando…" : "Trocar senha"}
          </button>
        </form>
      ) : (
        <form action={requestAction} className="space-y-4">
          <p className="text-sm text-slate-600">Informe o e-mail do seu acesso. Enviaremos um código para redefinir a senha.</p>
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
                defaultValue={requested.email}
                placeholder="voce@sualoja.com.br"
                className={inputClass}
              />
            </span>
          </label>
          {requested.error ? <ErrorBox message={requested.error} /> : null}
          <button type="submit" disabled={requesting} className={buttonClass}>
            {requesting ? <Loader2 className="h-5 w-5 animate-spin" /> : null}
            {requesting ? "Enviando…" : "Enviar código"}
          </button>
        </form>
      )}

      {!done ? (
        <Link href="/admin/login" className="block text-center text-sm font-semibold text-slate-500 hover:text-slate-800">
          Voltar ao login
        </Link>
      ) : null}
    </div>
  );
}

function ErrorBox({ message }: { message: string }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-700">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{message}</span>
    </div>
  );
}
