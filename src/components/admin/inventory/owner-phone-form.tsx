"use client";

import { useState, useTransition } from "react";

import { saveOwnerPhoneAction } from "@/actions/inventory-admin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** WhatsApp do dono: só a foto de notinha enviada por este número vira rascunho de compra. */
export function OwnerPhoneForm({ initial }: { initial: string }) {
  const [phone, setPhone] = useState(initial);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function save() {
    setMsg(null);
    startTransition(async () => {
      const r = await saveOwnerPhoneAction({ phone });
      setMsg(r.ok ? { ok: true, text: "Salvo." } : { ok: false, text: r.fieldErrors?.phone?.[0] ?? r.error });
    });
  }

  return (
    <div className="space-y-2 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
      <p className="text-sm font-semibold text-slate-800">WhatsApp do dono (notinhas por foto)</p>
      <p className="text-xs text-slate-500">
        Mande a foto do cupom fiscal ou recibo para o WhatsApp da loja, a partir deste número: o sistema lê e cria um rascunho para você conferir. Fotos de qualquer outro número seguem no atendimento normal.
      </p>
      <div className="flex gap-2">
        <Input className="h-11 border-slate-300 bg-white text-slate-900" inputMode="tel" placeholder="(44) 99999-9999" value={phone} onChange={(e) => setPhone(e.target.value)} aria-label="WhatsApp do dono" />
        <Button type="button" disabled={pending} onClick={save}>
          Salvar
        </Button>
      </div>
      {msg ? (
        <p role="status" className={msg.ok ? "text-sm text-emerald-700" : "text-sm text-red-700"}>
          {msg.text}
        </p>
      ) : null}
    </div>
  );
}
