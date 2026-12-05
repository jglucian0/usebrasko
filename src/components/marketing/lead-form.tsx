"use client";

import { useState, useTransition, type FormEvent } from "react";

import { submitPlatformLead, type LeadResult } from "@/actions/platform-lead";
import { LEAD_CURRENT_SYSTEMS, LEAD_SEGMENTS } from "@/core/platform-site/lead";
import { simulationLines, withSimulationMessage, type Simulation } from "@/core/platform-site/lead-context";
import { CTA, SIGNUP_PAGE } from "@/data/marketing-content";
import { formatPhone } from "@/lib/utils";

import { ButtonLink, CARD } from "./ui";

const INPUT = "h-12 w-full rounded-xl border border-zinc-300 bg-white px-4 text-base font-medium outline-none focus:border-bk-accent";

/** `bare`: sem a caixa em volta (dentro do modal, que já é uma). */
export function LeadForm({ salesWhatsAppUrl, bare = false, simulation = null }: { salesWhatsAppUrl: string | null; bare?: boolean; simulation?: Simulation | null }) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<LeadResult | null>(null);
  /* Campos controlados: o React 19 limparia o formulário em caso de erro se fossem soltos numa action. */
  const [fields, setFields] = useState({ name: "", business: "", whatsapp: "", segment: "", currentSystem: "", site: "" });
  const set = (key: keyof typeof fields, value: string) => setFields((f) => ({ ...f, [key]: value }));

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { site, ...input } = fields;
    startTransition(async () => {
      try {
        setResult(await submitPlatformLead(simulation ? { ...input, simulation } : input, site));
      } catch {
        setResult({ ok: false, error: "Falha de conexão. Tente novamente.", whatsappUrl: null });
      }
    });
  }

  if (result?.ok) {
    return (
      <div className={`${CARD} text-center`} role="status">
        <p className="text-lg font-semibold">{result.delivered ? SIGNUP_PAGE.success : SIGNUP_PAGE.onlyWhatsApp}</p>
        {result.whatsappUrl ? (
          <ButtonLink href={result.whatsappUrl} className="mt-5">
            {CTA.whatsapp}
          </ButtonLink>
        ) : null}
      </div>
    );
  }

  const whatsapp = result?.whatsappUrl ?? (salesWhatsAppUrl && simulation ? withSimulationMessage(salesWhatsAppUrl, simulation) : salesWhatsAppUrl);
  return (
    <form onSubmit={onSubmit} className={bare ? "grid gap-4" : `${CARD} grid gap-4`}>
      {simulation ? (
        <div className="brasko-dark rounded-xl p-4 text-sm">
          <p className="font-extrabold">{SIGNUP_PAGE.simulationTitle}</p>
          <ul className="mt-2 space-y-1 text-zinc-300">
            {simulationLines(simulation).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <label className="grid gap-1.5 text-sm font-medium">
        Nome
        <input required maxLength={80} autoComplete="name" value={fields.name} onChange={(e) => set("name", e.target.value)} className={INPUT} />
      </label>
      <label className="grid gap-1.5 text-sm font-medium">
        Nome da Loja
        <input required maxLength={100} autoComplete="organization" value={fields.business} onChange={(e) => set("business", e.target.value)} className={INPUT} />
      </label>
      <label className="grid gap-1.5 text-sm font-medium">
        WhatsApp
        <input required inputMode="tel" autoComplete="tel-national" placeholder="(11) 99999-9999" value={fields.whatsapp} onChange={(e) => set("whatsapp", formatPhone(e.target.value))} className={INPUT} />
      </label>
      <label className="grid gap-1.5 text-sm font-medium">
        Segmento
        <select required value={fields.segment} onChange={(e) => set("segment", e.target.value)} className={INPUT}>
          <option value="" disabled>
            Escolha
          </option>
          {LEAD_SEGMENTS.map((segment) => (
            <option key={segment}>{segment}</option>
          ))}
        </select>
      </label>
      <label className="grid gap-1.5 text-sm font-medium">
        Qual sistema você usa hoje? (opcional)
        <select value={fields.currentSystem} onChange={(e) => set("currentSystem", e.target.value)} className={INPUT}>
          <option value="">Prefiro não informar</option>
          {LEAD_CURRENT_SYSTEMS.map((system) => (
            <option key={system}>{system}</option>
          ))}
        </select>
      </label>
      {/* Campo-isca contra robôs: invisível para pessoas e leitores de tela. */}
      <input tabIndex={-1} autoComplete="off" aria-hidden className="hidden" value={fields.site} onChange={(e) => set("site", e.target.value)} />
      {result && !result.ok ? (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-medium text-red-700">
          {result.error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className="min-h-12 rounded-lg bg-bk-accent px-6 font-semibold text-white hover:bg-bk-accent-hover disabled:opacity-60">
        {pending ? "Enviando..." : SIGNUP_PAGE.submit}
      </button>
      {whatsapp ? (
        <ButtonLink href={whatsapp} variant="outline">
          {CTA.whatsapp}
        </ButtonLink>
      ) : null}
      <p className="text-center text-xs text-zinc-500">
        {SIGNUP_PAGE.privacy}{" "}
        <a href="/privacidade" className="underline">
          Privacidade
        </a>
      </p>
    </form>
  );
}
