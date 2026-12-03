"use client";

import { Loader2 } from "lucide-react";
import { useState, useTransition } from "react";

import { confirmTotpAction } from "@/actions/super-admin";

/** Primeiro acesso: lê o QR no aplicativo autenticador e confirma com o código gerado. */
export function TotpSetup({ qrDataUrl, secret }: { qrDataUrl: string; secret: string }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const confirm = () => {
    setError(null);
    startTransition(async () => {
      const result = await confirmTotpAction({ code });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      window.location.assign("/super-admin");
    });
  };

  return (
    <section className="mx-auto max-w-md space-y-4 rounded-2xl border border-white/10 bg-[#1B1F24] p-6">
      <h1 className="text-lg font-bold text-white">Ligue o autenticador</h1>
      <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-300">
        <li>Abra o Google Authenticator, o Authy ou outro aplicativo do tipo.</li>
        <li>Leia o código abaixo (ou digite a chave).</li>
        <li>Informe o número de 6 dígitos que aparecer.</li>
      </ol>
      {/* eslint-disable-next-line @next/next/no-img-element -- imagem gerada no servidor (data URL) */}
      <img src={qrDataUrl} alt="QR Code do autenticador" className="mx-auto h-48 w-48 rounded-lg bg-white p-2" />
      <p className="break-all rounded-lg bg-black/30 p-2 text-center font-mono text-xs text-slate-200">{secret}</p>
      <input
        className="h-12 w-full rounded-xl border border-white/10 bg-white/5 px-3 text-center text-lg tracking-widest text-white focus:border-[#FF5A1F] focus:outline-none"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={7}
        aria-label="Código de 6 dígitos"
        value={code}
        onChange={(e) => setCode(e.target.value)}
      />
      {error ? <p role="alert" className="text-sm text-red-300">{error}</p> : null}
      <button type="button" onClick={confirm} disabled={pending || code.replace(/\s/g, "").length < 6} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#FF5A1F] font-extrabold text-white disabled:opacity-50">
        {pending ? <Loader2 className="h-5 w-5 animate-spin" /> : null} Confirmar
      </button>
    </section>
  );
}
