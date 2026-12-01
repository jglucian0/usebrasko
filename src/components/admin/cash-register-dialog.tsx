"use client";

import { Wallet } from "lucide-react";
import { useState } from "react";

import { addSupply, addWithdrawal, closeShift, getCashRegister, openShift, type CashRegisterView } from "@/actions/finance-admin";
import { showAdminToast } from "@/components/admin/admin-toaster";
import { CashRegisterPanel, formatRegisterDateTime } from "@/components/admin/cash-register-panel";
import { Sheet } from "@/components/ui/sheet";
import { cn, formatCents } from "@/lib/utils";

/** Botão da barra de Pedidos: ponto verde = caixa aberto, neutro = fechado. */
export function CashButton({ open, onClick }: { open: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={open ? "Caixa aberto" : "Caixa fechado"}
      className={cn(
        "inline-flex h-10 items-center gap-1.5 rounded-xl border bg-white px-3 text-sm font-semibold transition hover:bg-zinc-50",
        open ? "border-emerald-200 text-emerald-700" : "border-zinc-200 text-zinc-700",
      )}
    >
      <span aria-hidden className={cn("h-2 w-2 rounded-full", open ? "bg-[#10B981]" : "bg-zinc-400")} />
      <Wallet className="h-4 w-4" />
      <span>Caixa</span>
    </button>
  );
}

const esc = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Comprovante para bobina de 80 mm, montado como HTML próprio (não depende do CSS do painel). */
export function buildCashReceiptHtml(storeName: string, view: CashRegisterView): string {
  const { drawer } = view;
  const { summary } = drawer;
  const row = (label: string, value: string, bold = false) =>
    `<div class="r${bold ? " b" : ""}"><span>${esc(label)}</span><span>${esc(value)}</span></div>`;
  const lines = [
    `<div class="c b">${esc(storeName.toUpperCase())}</div>`,
    `<div class="c">CAIXA EM FUNCIONAMENTO</div>`,
    drawer.shift ? `<div class="c">Abertura: ${formatRegisterDateTime(drawer.shift.openedAt)}</div>` : "",
    "<hr>",
    row("(+) SALDO INICIAL", formatCents(drawer.shift?.openingCents ?? 0)),
    `<div class="b">(+) ENTRADAS NO CAIXA</div>`,
    ...summary.lines.map((l) => row(`  ${l.label} (${l.count})`, formatCents(l.totalCents))),
    row("  Suprimentos", formatCents(drawer.suppliesCents)),
    row("TOTAL ENTRADAS", formatCents(summary.inflowCents), true),
    `<div class="b">(-) SAÍDAS DO CAIXA</div>`,
    ...drawer.withdrawals.map((w) => row(`  ${w.description}`, formatCents(w.amountCents))),
    row("TOTAL SAÍDAS", formatCents(summary.outflowCents), true),
    "<hr>",
    row("(=) SALDO FINAL", formatCents(summary.finalBalanceCents), true),
    row("Somente dinheiro em gaveta", formatCents(summary.cashInDrawerCents), true),
    `<div class="c">Impresso em ${formatRegisterDateTime(new Date().toISOString())}</div>`,
  ];
  return `<!doctype html><html><head><meta charset="utf-8"><title>Caixa</title><style>
@page{size:80mm auto;margin:3mm}body{width:74mm;margin:0;font:12px/1.35 "Courier New",monospace;color:#000}
.r{display:flex;justify-content:space-between;gap:6px}.b{font-weight:700}.c{text-align:center}hr{border:0;border-top:1px dashed #000;margin:6px 0}
</style></head><body>${lines.join("")}</body></html>`;
}

function printHtml(html: string) {
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  if (!doc || !frame.contentWindow) {
    frame.remove();
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  frame.contentWindow.focus();
  frame.contentWindow.print();
  setTimeout(() => frame.remove(), 2000);
}

export function CashRegisterDialog({ initialOpen, storeName }: { initialOpen: boolean; storeName: string }) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [view, setView] = useState<CashRegisterView | null>(null);
  const [isOpen, setIsOpen] = useState(initialOpen);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Lê o estado do caixa (só ao abrir o modal ou em "Atualizar"; não há polling). */
  async function load() {
    setBusy(true);
    try {
      const next = await getCashRegister();
      if (next) {
        setView(next);
        setIsOpen(next.isOpen);
      } else setError("Sem permissão para ver o caixa.");
    } catch {
      setError("Não foi possível carregar o caixa. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  async function mutate(run: () => Promise<{ ok: boolean; error?: string }>, success: string) {
    setBusy(true);
    setError(null);
    try {
      const result = await run();
      if (!result.ok) {
        setError(result.error ?? "Não foi possível concluir.");
        return;
      }
      showAdminToast(success);
      const next = await getCashRegister();
      if (next) {
        setView(next);
        setIsOpen(next.isOpen);
      }
    } catch {
      setError("Não foi possível concluir. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  function onButton() {
    setError(null);
    setSheetOpen(true);
    void load();
  }

  const date = view?.drawer.date ?? "";
  const shiftId = view?.drawer.shift?.id ?? "";

  return (
    <>
      <CashButton open={isOpen} onClick={onButton} />
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen} title="Caixa" side="right" className="sm:max-w-4xl">
        <div className="min-h-0 flex-1 overflow-y-auto">
          {view ? (
            <CashRegisterPanel
              view={view}
              storeName={storeName}
              now={Date.now()}
              error={error}
              actions={{
                busy,
                onRefresh: () => {
                  setError(null);
                  void load();
                },
                onOpen: (openingCents, notes) =>
                  void mutate(() => openShift({ date, openingCents, notes: notes.trim() || null }), "Caixa aberto."),
                onSupply: (amountCents, reason) => void mutate(() => addSupply({ shiftId, amountCents, reason }), "Entrada registrada."),
                onWithdraw: (amountCents, reason, accountId) =>
                  void mutate(() => addWithdrawal({ accountId, description: reason, amountCents, date }), "Saída registrada como despesa."),
                onClose: (countedCents, notes) =>
                  void mutate(() => closeShift({ date, countedCents, notes: notes.trim() || null }), "Caixa conferido e fechado."),
                onPrint: () => printHtml(buildCashReceiptHtml(storeName, view)),
              }}
            />
          ) : (
            <p className="p-6 text-sm text-slate-500" role="status">
              {error ?? "Carregando o caixa…"}
            </p>
          )}
        </div>
      </Sheet>
    </>
  );
}
