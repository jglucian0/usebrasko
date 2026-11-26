"use client";

import { Printer, X } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { Button } from "@/components/ui/button";
import type { PreBillData } from "@/lib/escpos-prebill";
import { formatCents, formatPhone } from "@/lib/utils";

const when = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

function PreBillPaper({ data, width }: { data: PreBillData; width: 58 | 80 }) {
  return (
    <article className="ticket-paper mx-auto bg-white p-2 font-mono text-[12px] leading-snug text-black" style={{ width: `${width}mm` }}>
      <header className="border-b border-dashed border-black pb-2 text-center">
        <p className="text-sm font-bold uppercase">{data.storeName}</p>
        {data.storePhone ? <p className="text-xs">Tel: {formatPhone(data.storePhone.replace(/^55/, ""))}</p> : null}
        <p className="mt-1 font-bold">CONFERÊNCIA DE CONTA</p>
        <p className="mt-1 inline-block border-2 border-black bg-black px-3 text-2xl font-extrabold text-white [-webkit-print-color-adjust:exact] [print-color-adjust:exact]">MESA {data.tableLabel}</p>
      </header>
      <section className="border-b border-dashed border-black py-2 text-xs">
        {data.waiterName ? <p>Garçom: {data.waiterName}</p> : null}
        <p>Pessoas: {data.guests}</p>
        <p>Abertura: {when(data.openedAt)}</p>
        <p>Impresso: {when(data.printedAt)}</p>
      </section>
      <section className="border-b border-dashed border-black py-2">
        <ul className="space-y-1">
          {data.lines.map((l, i) => (
            <li key={i}>
              <p className="flex justify-between gap-2 font-bold">
                <span className="min-w-0 [overflow-wrap:break-word]">
                  {l.quantity}x {l.name}
                </span>
                <span className="shrink-0">{formatCents(l.totalCents)}</span>
              </p>
              {l.addons.map((a, j) => (
                <p key={j} className="pl-3">
                  + {a}
                </p>
              ))}
            </li>
          ))}
        </ul>
      </section>
      <section className="space-y-0.5 py-2">
        <p className="flex justify-between">
          <span>Consumo</span>
          <span>{formatCents(data.subtotalCents)}</span>
        </p>
        {data.serviceFeePct > 0 && data.serviceFeeCents > 0 ? (
          <p className="flex justify-between">
            <span>Serviço ({data.serviceFeePct}%) - opcional</span>
            <span>{formatCents(data.serviceFeeCents)}</span>
          </p>
        ) : null}
        <p className="flex justify-between text-base font-extrabold">
          <span>TOTAL</span>
          <span>{formatCents(data.totalCents)}</span>
        </p>
        <p className="mt-2 border-2 border-black px-2 py-1 text-center text-xs font-extrabold">NÃO É DOCUMENTO FISCAL - CONFERÊNCIA</p>
      </section>
      <p className="border-t border-dashed border-black pt-2 text-center text-[10px]">Pagamento no caixa. Obrigado!</p>
    </article>
  );
}

/**
 * Conferência pelo navegador (plano B quando não há agente de impressão conectado). Usa as mesmas regras de impressão
 * da comanda: portal no <body>, `@media print` de globals.css esconde o resto da página.
 */
export function PreBillDialog({ data, onClose }: { data: PreBillData; onClose: () => void }) {
  const [width, setWidth] = useState<58 | 80>(80);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    try {
      const saved = Number(window.localStorage.getItem("kds:paper-width"));
      if (saved === 58 || saved === 80) setWidth(saved);
    } catch {
      /* armazenamento indisponível: segue com o padrão */
    }
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!mounted) return null;

  return createPortal(
    <div className="ticket-print-root admin-light pointer-events-auto fixed inset-0 z-[100] flex flex-col bg-black/80">
      <style>{`@media print { @page { size: ${width}mm auto; margin: 0; } }`}</style>
      <div className="ticket-no-print flex flex-wrap items-center justify-between gap-3 border-b border-border bg-background p-3">
        <span className="text-sm font-bold">Conferência • mesa {data.tableLabel}</span>
        <div className="flex gap-2">
          <Button size="sm" onClick={() => window.print()}>
            <Printer className="h-4 w-4" /> Imprimir
          </Button>
          <Button size="sm" variant="outline" onClick={onClose}>
            <X className="h-4 w-4" /> Fechar
          </Button>
        </div>
      </div>
      <div className="flex-1 overflow-auto p-4">
        <PreBillPaper data={data} width={width} />
      </div>
    </div>,
    document.body,
  );
}
