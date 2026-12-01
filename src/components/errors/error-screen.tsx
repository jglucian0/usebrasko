/* eslint-disable @next/next/no-img-element */
import Link from "next/link";

import { readableTextOn, type ErrorAction, type ErrorCopy, type ErrorStore } from "@/core/errors/error-context";

/** Fundo grafite com grade sutil, igual ao do login do painel. */
const GRID_BG: React.CSSProperties = {
  backgroundImage: [
    "radial-gradient(circle at 50% 0%, rgba(255,90,31,0.10), transparent 55%)",
    "linear-gradient(rgba(148,163,184,0.07) 1px, transparent 1px)",
    "linear-gradient(90deg, rgba(148,163,184,0.07) 1px, transparent 1px)",
  ].join(","),
  backgroundSize: "100% 100%, 44px 44px, 44px 44px",
};

type ErrorScreenProps = ErrorCopy & {
  /** Botão principal: link (`href`) ou ação (`onClick`, usada pelo "Tentar novamente"). */
  primary: Pick<ErrorAction, "label"> & { href?: string; onClick?: () => void };
  secondary?: ErrorAction;
  /** Presente = identidade da loja (cor, nome e logo dela); ausente = identidade Brasko. */
  store?: ErrorStore;
  /** Código curto do erro para o suporte (nunca a mensagem técnica). */
  reference?: string;
};

/**
 * Página de erro (404 e 500). Sem tema de passaporte, sem fonte condensada e sem âmbar fixo: a Brasko usa grafite + brasa;
 * a loja usa a própria cor. O botão principal tem altura mínima de toque (h-11).
 */
export function ErrorScreen({ code, title, message, primary, secondary, store, reference }: ErrorScreenProps) {
  const color = store?.color ?? "#FF5A1F";
  const buttonClass =
    "inline-flex h-11 w-full items-center justify-center rounded-xl px-4 text-base font-bold transition hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#121417] focus-visible:ring-offset-2";
  const buttonStyle = store ? { backgroundColor: color, color: readableTextOn(color) } : undefined;
  const brandButton = store ? "" : " bg-[#FF5A1F] text-white hover:bg-[#E04812]";

  return (
    <main
      data-variant={store ? "store" : "brasko"}
      className={`flex min-h-dvh flex-col items-center justify-center gap-6 px-4 py-8 font-sans ${store ? "bg-[#F4F6F9]" : "bg-[#121417]"}`}
      style={store ? undefined : GRID_BG}
    >
      <section className="w-full max-w-[440px] space-y-5 rounded-2xl bg-white p-6 text-center text-slate-900 shadow-2xl sm:p-8">
        <div className="flex flex-col items-center gap-3">
          {store ? (
            store.logoUrl ? (
              <img src={store.logoUrl} alt={store.name} className="h-12 w-auto max-w-[200px] object-contain" />
            ) : (
              <p className="text-lg font-extrabold" style={{ color: "#121417" }}>
                {store.name}
              </p>
            )
          ) : (
            <img src="/brasko/brasko-horizontal-principal.webp" alt="Brasko" width={2400} height={487} className="h-9 w-auto" />
          )}
          <span
            data-testid="error-code"
            className="inline-block rounded-full border border-slate-200 bg-slate-50 px-3 py-0.5 text-[11px] font-semibold tracking-wider text-slate-500"
          >
            {code}
          </span>
        </div>

        <div className="space-y-2">
          <h1 className="text-2xl font-extrabold text-slate-900">{title}</h1>
          <p className="text-sm text-slate-600">{message}</p>
        </div>

        <div className="space-y-3">
          {primary.href ? (
            <Link href={primary.href} className={buttonClass + brandButton} style={buttonStyle}>
              {primary.label}
            </Link>
          ) : (
            <button type="button" onClick={primary.onClick} className={buttonClass + brandButton} style={buttonStyle}>
              {primary.label}
            </button>
          )}
          {secondary ? (
            <Link href={secondary.href} className="block text-sm font-semibold text-slate-500 hover:text-slate-800">
              {secondary.label}
            </Link>
          ) : null}
        </div>

        {reference ? <p className="text-[11px] text-slate-400">Código de suporte: {reference}</p> : null}
      </section>
    </main>
  );
}
