"use client";

import { ArrowRight } from "lucide-react";
import { useState, useTransition, type FormEvent } from "react";

import { submitPlatformLead, type LeadResult } from "@/actions/platform-lead";
import { quickLeadSchema } from "@/core/platform-site/lead";
import { QUICK_LEAD, SIGNUP_PAGE } from "@/data/marketing-content";
import { formatPhone } from "@/lib/utils";

import { BUTTON, ButtonLink, VARIANTS } from "./ui";

const INPUT = "h-12 w-full rounded-xl border border-zinc-300 bg-white px-4 text-base font-medium outline-none focus:border-bk-accent";

/** Dois campos: registra o pedido de implantação e abre a conversa com o comercial em outra aba. */
export function QuickLeadForm({ salesWhatsAppUrl }: { salesWhatsAppUrl: string | null }) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<LeadResult | null>(null);
  const [fields, setFields] = useState({ business: "", whatsapp: "", site: "" });
  const set = (key: keyof typeof fields, value: string) => setFields((f) => ({ ...f, [key]: value }));

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = { quick: true as const, business: fields.business, whatsapp: fields.whatsapp };
    const checked = quickLeadSchema.safeParse(input);
    if (!checked.success) {
      setResult({ ok: false, error: checked.error.issues[0]?.message ?? "Confira os dados.", whatsappUrl: null });
      return;
    }
    /* A aba precisa nascer no próprio toque: depois da resposta do servidor o navegador a bloquearia. */
    const tab = salesWhatsAppUrl ? window.open("", "_blank") : null;
    if (tab) tab.opener = null;
    startTransition(async () => {
      try {
        const response = await submitPlatformLead(input, fields.site);
        if (response.ok && response.whatsappUrl) tab?.location.replace(response.whatsappUrl);
        else tab?.close();
        setResult(response);
      } catch {
        tab?.close();
        setResult({ ok: false, error: "Falha de conexão. Tente novamente.", whatsappUrl: salesWhatsAppUrl });
      }
    });
  }

  if (result?.ok) {
    return (
      <div className="text-center" role="status">
        <p className="text-lg font-semibold">{result.whatsappUrl ? QUICK_LEAD.opened : SIGNUP_PAGE.success}</p>
        {result.whatsappUrl ? (
          <ButtonLink href={result.whatsappUrl} className="mt-5">
            {QUICK_LEAD.openAgain}
          </ButtonLink>
        ) : null}
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <label className="grid gap-1.5 text-sm font-medium">
        {QUICK_LEAD.business}
        <input required maxLength={100} autoComplete="organization" value={fields.business} onChange={(e) => set("business", e.target.value)} className={INPUT} />
      </label>
      <label className="grid gap-1.5 text-sm font-medium">
        {QUICK_LEAD.whatsapp}
        <input required inputMode="tel" autoComplete="tel-national" placeholder="(11) 99999-9999" value={fields.whatsapp} onChange={(e) => set("whatsapp", formatPhone(e.target.value))} className={INPUT} />
      </label>
      {/* Campo-isca contra robôs: invisível para pessoas e leitores de tela. */}
      <input tabIndex={-1} autoComplete="off" aria-hidden className="hidden" value={fields.site} onChange={(e) => set("site", e.target.value)} />
      {result && !result.ok ? (
        <div role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-medium text-red-700">
          {result.error}
          {result.whatsappUrl ? (
            <a href={result.whatsappUrl} target="_blank" rel="noopener noreferrer" className="mt-1 block font-bold underline">
              {QUICK_LEAD.openAgain}
            </a>
          ) : null}
        </div>
      ) : null}
      <button type="submit" disabled={pending} className={`${BUTTON} ${VARIANTS.primary} w-full py-3 disabled:opacity-60`}>
        {pending ? "Enviando..." : salesWhatsAppUrl ? QUICK_LEAD.submit : QUICK_LEAD.submitNoWhatsApp}
        <ArrowRight aria-hidden className="size-4 shrink-0" />
      </button>
      <p className="text-center text-xs text-zinc-500">
        {SIGNUP_PAGE.privacy}{" "}
        <a href="/privacidade" className="underline">
          Privacidade
        </a>
      </p>
    </form>
  );
}
