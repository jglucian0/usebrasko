"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";

import { tenantUrls } from "@/core/super-admin/urls";

function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label={`Copiar ${value}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          /* sem permissão de área de transferência: o endereço continua visível para copiar à mão */
        }
      }}
      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-white/10 px-2.5 text-xs font-semibold text-slate-200 hover:bg-white/10"
    >
      {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
      {copied ? "Copiado" : "Copiar"}
    </button>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/5 px-3 py-2">
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{label}</p>
        <p className="truncate font-mono text-sm text-white">{value}</p>
      </div>
      <CopyButton value={value} />
    </div>
  );
}

/** Endereços prontos da loja (com botão de copiar) e, havendo domínio próprio, a instrução de DNS para o cliente. */
export function TenantUrlsPanel({ slug, host, baseDomain, panelHost }: { slug: string; host: string | null; baseDomain: string | null; panelHost: string | null }) {
  const urls = tenantUrls({ slug, host, baseDomain, panelHost });
  return (
    <section data-testid="tenant-urls" className="space-y-2">
      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Endereços da loja</h3>
      <Row label={urls.storefront.label} value={urls.storefront.url} />
      <Row label={urls.panel.label} value={urls.panel.url} />
      {urls.custom.map((c) => (
        <Row key={c.url} label={c.label} value={c.url} />
      ))}
      {urls.dns.length > 0 ? (
        <div className="rounded-lg border border-amber-400/30 bg-amber-400/10 p-3 text-xs text-amber-100">
          <p className="mb-1 font-bold">DNS do domínio próprio (o cliente cria no provedor dele):</p>
          <ul className="space-y-0.5 font-mono">
            {urls.dns.map((r) => (
              <li key={r.name}>
                {r.type} {r.name} → {r.target}
              </li>
            ))}
          </ul>
          <p className="mt-1.5">Depois, o operador liga o domínio ao Worker (ver CLOUDFLARE.md).</p>
        </div>
      ) : null}
    </section>
  );
}
