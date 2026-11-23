"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import type { PrintReason } from "@/core/store/print-settings";
import { PRINT_REASON_NOTICE } from "@/core/store/print-settings";
import type { AdminOrderView } from "@/infra/db/admin-orders";

import { OrderTicketPaper, type PaperWidth } from "./order-ticket";

export type PrintJob = {
  key: string;
  order: AdminOrderView;
  reason: PrintReason | "TEST";
  copies: number;
  width: PaperWidth;
};

/** Se o navegador não avisar o fim da impressão, segue para a próxima comanda depois deste tempo. */
const SAFETY_TIMEOUT_MS = 10_000;

/**
 * Imprime UMA comanda sem abrir a visualização: renderiza fora da tela, chama a impressão do navegador e avisa quando
 * terminou. Com o Chrome aberto com --kiosk-printing, sai direto na impressora padrão, sem janela. Sem isso, o navegador
 * mostra a janela de impressão normal (por isso a tela de configuração ensina a ativar).
 */
export function AutoTicketPrinter({
  job,
  storeName,
  storePhone,
  etaMinutes,
  onDone,
}: {
  job: PrintJob;
  storeName: string;
  storePhone: string | null;
  etaMinutes: number;
  onDone: () => void;
}) {
  const [mounted, setMounted] = useState(false);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!mounted) return;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      window.removeEventListener("afterprint", finish);
      window.clearTimeout(safety);
      doneRef.current();
    };
    const safety = window.setTimeout(finish, SAFETY_TIMEOUT_MS);
    window.addEventListener("afterprint", finish);
    // Dá um quadro para o navegador montar o papel antes de imprimir.
    const start = window.setTimeout(() => window.print(), 200);
    return () => {
      window.clearTimeout(start);
      window.clearTimeout(safety);
      window.removeEventListener("afterprint", finish);
    };
  }, [mounted, job.key]);

  if (!mounted) return null;

  const notice = job.reason === "TEST" ? "TESTE DE IMPRESSÃO" : PRINT_REASON_NOTICE[job.reason];
  return createPortal(
    <div className="ticket-print-root ticket-autoprint admin-light" aria-hidden="true">
      <style>{`@media print { @page { size: ${job.width}mm auto; margin: 0; } }`}</style>
      {Array.from({ length: job.copies }, (_, i) => (
        <div key={i} className="ticket-copy">
          <OrderTicketPaper order={job.order} storeName={storeName} storePhone={storePhone} etaMinutes={etaMinutes} width={job.width} notice={notice} />
        </div>
      ))}
    </div>,
    document.body,
  );
}
