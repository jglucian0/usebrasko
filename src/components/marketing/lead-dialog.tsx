"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { ArrowRight, X } from "lucide-react";
import { useState, type MouseEvent } from "react";

import { QUICK_LEAD } from "@/data/marketing-content";

import { QuickLeadForm } from "./quick-lead-form";
import { BUTTON, VARIANTS } from "./ui";

/**
 * Chamada principal de venda: abre a captura rápida sem sair da página. É um link de verdade para /comecar (o
 * formulário completo), então funciona sem JavaScript e com "abrir em nova aba".
 */
export function LeadCta({ label, salesWhatsAppUrl, className = "" }: { label: string; salesWhatsAppUrl: string | null; className?: string }) {
  const [open, setOpen] = useState(false);

  function onClick(event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    setOpen(true);
  }

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <a href="/comecar" onClick={onClick} className={`${BUTTON} ${VARIANTS.primary} ${className}`}>
        {label}
        <ArrowRight aria-hidden className="size-4 shrink-0" />
      </a>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-zinc-950/60 backdrop-blur-sm" />
        <Dialog.Content className="brasko-portal fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-1.5rem)] w-[min(28rem,calc(100%-1.5rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl bg-white p-6 text-left text-zinc-950 shadow-2xl sm:p-8">
          <div className="mb-6 flex items-start justify-between gap-3">
            <div>
              <Dialog.Title className="text-xl font-semibold">{QUICK_LEAD.title}</Dialog.Title>
              <Dialog.Description className="mt-1 text-sm text-zinc-600">{QUICK_LEAD.subtitle}</Dialog.Description>
            </div>
            <Dialog.Close aria-label="Fechar" className="grid size-11 shrink-0 place-items-center rounded-lg border border-zinc-200 bg-white">
              <X aria-hidden className="size-5" />
            </Dialog.Close>
          </div>
          <QuickLeadForm salesWhatsAppUrl={salesWhatsAppUrl} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
