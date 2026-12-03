"use client";

import { Loader2, RefreshCw, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { sendMarketingTestAction } from "@/actions/super-marketing";

type Option = { id: string; label: string };

const field = "h-11 w-full rounded-lg border border-white/10 bg-[#121417] px-3 text-sm text-slate-100";

export function MarketingTestForm({ stores, templates }: { stores: Option[]; templates: Option[] }) {
  const router = useRouter();
  const [tenantId, setTenantId] = useState(stores[0]?.id ?? "");
  const [key, setKey] = useState(templates[0]?.id ?? "");
  const [phone, setPhone] = useState("");
  const [result, setResult] = useState<{ ok: boolean; text: string; preview?: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setResult(null);
    startTransition(async () => {
      const response = await sendMarketingTestAction({ tenantId, key, phone });
      setResult(
        response.ok
          ? { ok: true, text: `A Meta aceitou o modelo "${response.data.templateName}". Atualize em instantes para ver se foi entregue.`, preview: response.data.preview }
          : { ok: false, text: response.error },
      );
      router.refresh();
    });
  }

  if (stores.length === 0) return <p className="text-sm text-slate-400">Nenhuma loja com WhatsApp conectado.</p>;

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid gap-3 md:grid-cols-3">
        <label className="space-y-1 text-xs text-slate-400">
          Loja (o envio sai do número dela)
          <select className={field} value={tenantId} onChange={(e) => setTenantId(e.target.value)}>
            {stores.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-xs text-slate-400">
          Modelo
          <select className={field} value={key} onChange={(e) => setKey(e.target.value)}>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>{t.label}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-xs text-slate-400">
          Enviar para (WhatsApp com DDD)
          <input className={field} value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="(44) 99999-9999" />
        </label>
      </div>
      <p className="text-xs text-slate-500">É uma mensagem de verdade: a Meta cobra a conta da loja. Use um número seu ou de quem pediu o teste. Limite de 10 por hora.</p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={pending || !phone.trim()} className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#FF5A1F] px-4 text-sm font-bold text-white disabled:opacity-50">
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Enviar teste
        </button>
        <button type="button" onClick={() => router.refresh()} className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-white/10 px-3 text-sm font-semibold text-slate-200 hover:bg-white/10">
          <RefreshCw className="h-4 w-4" /> Atualizar status
        </button>
      </div>
      {result ? (
        <div role="status" className={`rounded-xl border p-3 text-sm ${result.ok ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-100" : "border-red-400/30 bg-red-400/10 text-red-100"}`}>
          <p>{result.text}</p>
          {result.preview ? <p className="mt-2 rounded-lg bg-black/20 p-2 text-slate-200">{result.preview}</p> : null}
        </div>
      ) : null}
    </form>
  );
}
