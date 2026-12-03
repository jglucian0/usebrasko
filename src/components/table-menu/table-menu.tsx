"use client";

import { BellRing, CheckCircle2, X, ChevronDown, ChevronUp, Minus, Plus, Receipt, ShoppingBag, Trash2 } from "lucide-react";
import { useState } from "react";

import { requestWaiterFromQr, submitQrOrder } from "@/actions/table-qr";
import type { PublicTenant } from "@/actions/storefront";
import { StoreLogo } from "@/components/storefront/store-logo";

import type { CatalogCategory } from "@/core/schemas/product";
import type { StoreStatus } from "@/core/store/opening-hours";
import { CartProvider, useCart } from "@/components/storefront/cart-provider";
import { lineUnitTotal } from "@/components/storefront/cart-storage";
import { Menu } from "@/components/storefront/menu";
import { OverlayProvider, useOverlayOpen } from "@/components/storefront/overlay-context";
import { brandStyle, cn, formatCents } from "@/lib/utils";
import { useAttemptKey } from "@/lib/use-attempt-key";

type Props = {
  tenant: PublicTenant;
  store: StoreStatus;
  categories: CatalogCategory[];
  token: string;
  tableLabel: string;
  /** A mesa já tem conta aberta (por isso "Chamar garçom"/"Pedir a conta" funcionam). */
  hasOpenSession: boolean;
  /** O cliente pode abrir a mesa pelo QR. Senão só pede depois que a equipe abrir. */
  canOpenTable: boolean;
  callEnabled: boolean;
};

function TableMenuInner({ tenant, store, categories, token, tableLabel, hasOpenSession, canOpenTable, callEnabled }: Props) {
  const { lines, count, subtotalCents, hydrated, setQuantity, removeLine, clear } = useCart();
  const overlayOpen = useOverlayOpen();
  const [bagOpen, setBagOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<number | null>(null);
  const [open, setOpen] = useState(hasOpenSession);
  const [requested, setRequested] = useState<"CALL" | "BILL" | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);
  /** Painel "Chamar garçom / Pedir a conta", aberto tocando no nome da mesa (sem precisar pedir algo antes). */
  const [helpOpen, setHelpOpen] = useState(false);

  const empty = !hydrated || count === 0;
  const blocked = !open && !canOpenTable;

  const attempt = useAttemptKey([token, lines]);

  async function send() {
    setSending(true);
    setError(null);
    try {
      const notes = lines
        .filter((l) => l.note)
        .map((l) => `${l.name}: ${l.note}`)
        .join("; ");
      const r = await submitQrOrder({
        token,
        items: lines.map((l) => ({
          productId: l.productId,
          quantity: l.quantity,
          addons: l.addons.map((a) => ({ addonId: a.addonId, quantity: a.quantity })),
        })),
        notes: notes || null,
        idempotencyKey: attempt.key,
      });
      if (!r.ok) {
        setError(r.error);
      } else {
        attempt.renew();
        setSent(r.data.orderNumber);
        setOpen(true);
        clear();
        setBagOpen(false);
      }
    } catch {
      setError("Sem conexão. Tente de novo ou chame o garçom.");
    } finally {
      setSending(false);
    }
  }

  async function request(kind: "CALL" | "BILL") {
    setRequestError(null);
    try {
      const r = await requestWaiterFromQr({ token, kind });
      if (r.ok) setRequested(kind);
      else setRequestError(r.error);
    } catch {
      setRequestError("Sem conexão. Chame o garçom pessoalmente.");
    }
  }

  if (sent !== null) {
    return (
      <div style={brandStyle(tenant.primaryColor)} className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-[#071329] p-8 text-center text-white">
        <CheckCircle2 className="h-16 w-16 text-emerald-400" />
        <h1 className="text-2xl font-extrabold">Pedido enviado!</h1>
        <p className="max-w-sm text-sm text-white/70">
          Pedido #{sent} da mesa {tableLabel} já está na cozinha. O garçom traz até você. A conta fica aberta e você paga no fim.
        </p>
        <div className="mt-2 flex w-full max-w-xs flex-col gap-2">
          <button type="button" onClick={() => setSent(null)} className="h-12 rounded-2xl bg-brand font-bold text-brand-fg">
            Pedir mais alguma coisa
          </button>
          {callEnabled ? <RequestButtons requested={requested} error={requestError} onRequest={request} /> : null}
        </div>
      </div>
    );
  }

  return (
    <div style={brandStyle(tenant.primaryColor)} className="min-h-dvh bg-[#071329]">
      <header className="flex h-16 items-center justify-between border-b border-white/10 bg-[#071329] px-4">
        <StoreLogo store={{ name: tenant.name, logoUrl: tenant.logoUrl, flagship: tenant.brand.flagship }} />
        {callEnabled ? (
          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            aria-haspopup="dialog"
            aria-label={`Mesa ${tableLabel}: chamar garçom ou pedir a conta`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3 py-1.5 text-sm font-extrabold text-brand-fg transition active:scale-95"
          >
            <BellRing className="h-4 w-4" /> Mesa {tableLabel}
          </button>
        ) : (
          <span className="rounded-xl bg-brand px-3 py-1.5 text-sm font-extrabold text-brand-fg">Mesa {tableLabel}</span>
        )}
      </header>

      {helpOpen ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60" onClick={() => setHelpOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Mesa ${tableLabel}`}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-3 rounded-t-3xl bg-[#121417] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-white"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold">Mesa {tableLabel}</h2>
              <button type="button" aria-label="Fechar" onClick={() => setHelpOpen(false)} className="rounded-full p-1.5 text-white/70 hover:bg-white/10">
                <X className="h-5 w-5" />
              </button>
            </div>
            {open ? (
              <RequestButtons requested={requested} error={requestError} onRequest={request} dark />
            ) : (
              <p className="rounded-xl bg-white/10 p-3 text-sm text-white/80">
                A conta desta mesa ainda não foi aberta. Faça o primeiro pedido ou chame um atendente pessoalmente.
              </p>
            )}
          </div>
        </div>
      ) : null}

      <main className="pb-44">
        {blocked ? (
          <p className="bg-amber-500/20 px-4 py-3 text-center text-sm font-semibold text-amber-200">
            Sua mesa ainda não foi aberta. Chame um atendente para abrir e depois faça o pedido por aqui.
          </p>
        ) : (
          <p className="bg-[#0A2540] px-4 py-3 text-center text-sm text-white/80">
            Escolha seus itens e envie. O pedido vai direto para a cozinha e a conta fica aberta na mesa.
          </p>
        )}
        <Menu categories={categories} storeOpen={store.isOpen && !blocked} />
        {callEnabled && open ? (
          <div className="mx-auto max-w-md space-y-2 px-4 pt-6">
            <RequestButtons requested={requested} error={requestError} onRequest={request} dark />
          </div>
        ) : null}
      </main>

      {!overlayOpen ? (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_rgba(0,0,0,0.15)]">
          {bagOpen && !empty ? (
            <ul className="max-h-[45dvh] divide-y divide-slate-100 overflow-y-auto px-4">
              {lines.map((l) => (
                <li key={l.key} className="flex items-center gap-3 py-3 text-[#0A2540]">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{l.name}</p>
                    {l.addons.length > 0 ? (
                      <p className="truncate text-xs text-slate-500">+ {l.addons.map((a) => `${a.quantity > 1 ? `${a.quantity}x ` : ""}${a.name}`).join(", ")}</p>
                    ) : null}
                    {l.note ? <p className="truncate text-xs italic text-slate-500">obs: {l.note}</p> : null}
                    <p className="text-xs font-bold text-amber-600">{formatCents(lineUnitTotal(l) * l.quantity)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" aria-label="Diminuir" onClick={() => setQuantity(l.key, l.quantity - 1)} className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-200">
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="w-5 text-center text-sm font-bold">{l.quantity}</span>
                    <button type="button" aria-label="Aumentar" onClick={() => setQuantity(l.key, l.quantity + 1)} className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F59E0B]">
                      <Plus className="h-4 w-4" />
                    </button>
                    <button type="button" aria-label="Remover item" onClick={() => removeLine(l.key)} className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:text-red-500">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}

          <div className="space-y-2 p-3">
            {error ? (
              <p role="alert" className="rounded-xl bg-red-50 p-2 text-center text-xs font-semibold text-red-600">
                {error}
              </p>
            ) : null}
            {!store.isOpen ? <p className="text-center text-xs text-slate-500">O restaurante está fechado no momento.</p> : null}
            {!empty ? (
              <button type="button" onClick={() => setBagOpen((v) => !v)} className="mx-auto flex items-center gap-1 text-xs font-semibold text-slate-600">
                Sacola ({count} {count === 1 ? "item" : "itens"})
                {bagOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
              </button>
            ) : null}
            <button
              type="button"
              onClick={send}
              disabled={empty || !store.isOpen || blocked || sending}
              className={cn(
                "flex h-14 w-full items-center justify-center gap-2 rounded-2xl px-4 font-bold shadow-lg transition active:scale-[0.99]",
                empty || !store.isOpen || blocked || sending ? "cursor-not-allowed bg-slate-200 text-slate-400" : "bg-[#25D366] text-[#052e16] hover:brightness-105",
              )}
            >
              <ShoppingBag className="h-5 w-5" />
              {sending ? "Enviando…" : empty ? "Escolha seus itens" : `Enviar para a cozinha (${formatCents(subtotalCents)})`}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function RequestButtons({
  requested,
  error,
  onRequest,
  dark,
}: {
  requested: "CALL" | "BILL" | null;
  error: string | null;
  onRequest: (kind: "CALL" | "BILL") => void;
  dark?: boolean;
}) {
  const base = dark ? "border-white/20 text-white" : "border-white/30 text-white";
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => onRequest("CALL")} className={cn("flex h-12 items-center justify-center gap-2 rounded-2xl border text-sm font-bold", base)}>
          <BellRing className="h-4 w-4" /> Chamar garçom
        </button>
        <button type="button" onClick={() => onRequest("BILL")} className={cn("flex h-12 items-center justify-center gap-2 rounded-2xl border text-sm font-bold", base)}>
          <Receipt className="h-4 w-4" /> Pedir a conta
        </button>
      </div>
      {requested ? (
        <p role="status" className="text-center text-xs font-semibold text-emerald-300">
          {requested === "BILL" ? "Avisamos que você quer a conta." : "Avisamos o garçom. Já vem!"}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-center text-xs font-semibold text-red-300">
          {error}
        </p>
      ) : null}
    </>
  );
}

/** Cardápio da mesa (QR): mesmo cardápio do site, sem login. Cada pedido vai para a cozinha e entra na conta da mesa. */
export function TableMenu(props: Props) {
  return (
    <CartProvider tenantId={`table-${props.tenant.id}-${props.tableLabel}`}>
      <OverlayProvider>
        <TableMenuInner {...props} />
      </OverlayProvider>
    </CartProvider>
  );
}
