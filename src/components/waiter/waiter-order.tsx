"use client";

import { ArrowLeft, ChevronDown, ChevronUp, Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import type { PublicTenant } from "@/actions/storefront";
import { waiterPlaceOrder } from "@/actions/waiter";
import { CartProvider, useCart } from "@/components/storefront/cart-provider";
import { lineUnitTotal } from "@/components/storefront/cart-storage";
import { Menu } from "@/components/storefront/menu";
import { OverlayProvider, useOverlayOpen } from "@/components/storefront/overlay-context";
import type { CatalogCategory } from "@/core/schemas/product";
import { brandStyle, cn, formatCents } from "@/lib/utils";
import { useAttemptKey } from "@/lib/use-attempt-key";

type Props = {
  tenant: PublicTenant;
  categories: CatalogCategory[];
  storeOpen: boolean;
  tableId: string;
  tableLabel: string;
  guests: number;
  onBack: () => void;
  /** Pedido enviado: o app volta ao quadro e mostra o número. */
  onSent: (orderNumber: number) => void;
};

function WaiterOrderInner({ categories, storeOpen, tableId, tableLabel, guests, onBack, onSent }: Omit<Props, "tenant">) {
  const { lines, count, subtotalCents, hydrated, setQuantity, removeLine, clear } = useCart();
  const overlayOpen = useOverlayOpen();
  const headerRef = useRef<HTMLElement>(null);
  /* A barra de busca/categorias do cardápio ancora logo ABAIXO deste cabeçalho (altura medida, pois inclui a área segura do iPhone). */
  const [headerHeight, setHeaderHeight] = useState(0);
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const measure = () => setHeaderHeight(el.getBoundingClientRect().height);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const [bagOpen, setBagOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");

  const empty = !hydrated || count === 0;
  const blocked = empty || !storeOpen || sending;
  const attempt = useAttemptKey([tableId, lines, note]);

  async function send() {
    setSending(true);
    setError(null);
    try {
      const itemNotes = lines
        .filter((l) => l.note)
        .map((l) => `${l.name}: ${l.note}`)
        .join("; ");
      const notes = [note.trim(), itemNotes].filter(Boolean).join(" | ");
      const r = await waiterPlaceOrder({
        tableId,
        guests,
        items: lines.map((l) => ({
          productId: l.productId,
          quantity: l.quantity,
          addons: l.addons.map((a) => ({ addonId: a.addonId, quantity: a.quantity })),
        })),
        notes: notes || null,
        idempotencyKey: attempt.key,
      });
      if (!r.ok) setError(r.error);
      else {
        attempt.renew();
        clear();
        onSent(r.data.orderNumber);
      }
    } catch {
      setError("Sem conexão. Tente de novo.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="min-h-dvh bg-[#0C0E11]">
      <header ref={headerRef} className="sticky top-0 z-40 flex h-auto items-center justify-between gap-3 border-b border-white/10 bg-[#0C0E11] px-3 pb-2 pt-[calc(max(env(safe-area-inset-top),2rem)+2.375rem)]">
        <button type="button" onClick={onBack} className="flex h-10 items-center gap-1 rounded-xl px-2 text-sm font-semibold text-white/80">
          <ArrowLeft className="h-5 w-5" /> Mesas
        </button>
        <span className="rounded-xl bg-[#FF5A1F] px-3 py-1.5 text-sm font-extrabold text-white">Mesa {tableLabel}</span>
      </header>

      <main className="pb-52">
        {!storeOpen ? <p className="bg-red-500/20 px-4 py-3 text-center text-sm font-semibold text-red-200">O restaurante está fechado: não dá para lançar pedido agora.</p> : null}
        <Menu categories={categories} storeOpen={storeOpen} stickyTop={headerHeight > 0 ? `${headerHeight}px` : undefined} />
      </main>

      {!overlayOpen ? (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_rgba(0,0,0,0.15)]">
          {bagOpen && !empty ? (
            <ul className="max-h-[45dvh] divide-y divide-slate-100 overflow-y-auto px-4">
              {lines.map((l) => (
                <li key={l.key} className="flex items-center gap-3 py-3 text-slate-900">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{l.name}</p>
                    {l.addons.length > 0 ? (
                      <p className="truncate text-xs text-slate-500">+ {l.addons.map((a) => `${a.quantity > 1 ? `${a.quantity}x ` : ""}${a.name}`).join(", ")}</p>
                    ) : null}
                    {l.note ? <p className="truncate text-xs italic text-slate-500">obs: {l.note}</p> : null}
                    <p className="text-xs font-bold text-[#E04A12]">{formatCents(lineUnitTotal(l) * l.quantity)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" aria-label="Diminuir" onClick={() => setQuantity(l.key, l.quantity - 1)} className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-200">
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="w-5 text-center text-sm font-bold">{l.quantity}</span>
                    <button type="button" aria-label="Aumentar" onClick={() => setQuantity(l.key, l.quantity + 1)} className="flex h-9 w-9 items-center justify-center rounded-full bg-[#FF5A1F]">
                      <Plus className="h-4 w-4" />
                    </button>
                    <button type="button" aria-label="Remover item" onClick={() => removeLine(l.key)} className="flex h-9 w-9 items-center justify-center rounded-full text-slate-400 hover:text-red-500">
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
            {!empty ? (
              <>
                <button type="button" onClick={() => setBagOpen((v) => !v)} className="mx-auto flex items-center gap-1 text-xs font-semibold text-slate-600">
                  Sacola ({count} {count === 1 ? "item" : "itens"})
                  {bagOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
                </button>
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={200}
                  placeholder="Observação para a cozinha (opcional)"
                  className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm text-slate-900 placeholder:text-slate-400"
                />
              </>
            ) : null}
            <button
              type="button"
              onClick={send}
              disabled={blocked}
              className={cn(
                "flex h-14 w-full items-center justify-center gap-2 rounded-2xl px-4 font-bold shadow-lg transition active:scale-[0.99]",
                blocked ? "cursor-not-allowed bg-slate-200 text-slate-400" : "bg-[#25D366] text-[#052e16]",
              )}
            >
              <ShoppingBag className="h-5 w-5" />
              {sending ? "Enviando…" : empty ? "Escolha os itens" : `Enviar para a cozinha (${formatCents(subtotalCents)})`}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Lançamento do pedido pelo garçom: mesmo cardápio do site (com adicionais), enviado direto para a cozinha. */
export function WaiterOrder({ tenant, ...props }: Props) {
  return (
    <div style={brandStyle(tenant.primaryColor)}>
      <CartProvider tenantId={`waiter-${tenant.id}-${props.tableLabel}`}>
        <OverlayProvider>
          <WaiterOrderInner {...props} />
        </OverlayProvider>
      </CartProvider>
    </div>
  );
}
