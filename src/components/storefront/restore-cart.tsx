"use client";

import { Loader2, ShoppingBag } from "lucide-react";
import { useEffect, useState } from "react";

import type { RestoredLine } from "@/core/cart/saved-cart";

import { buildLineKey, saveCart, type CartLine } from "./cart-storage";

/**
 * Grava o carrinho restaurado no navegador (no lugar do que houver) e segue para o checkout. Se algo saiu do cardápio,
 * mostra o aviso antes, para o cliente não ser pego de surpresa.
 */
export function RestoreCart({
  tenantId,
  lines,
  dropped,
  adjusted,
}: {
  tenantId: string;
  lines: RestoredLine[];
  dropped: string[];
  adjusted: boolean;
}) {
  const [ready, setReady] = useState(false);
  const hasNotice = dropped.length > 0 || adjusted;

  useEffect(() => {
    const cart: CartLine[] = lines.map((l) => {
      const addons = l.addons.map((a) => ({ addonId: a.addonId, name: a.name, priceCents: a.priceCents, quantity: a.quantity }));
      return {
        key: buildLineKey(l.productId, addons, l.note ?? ""),
        productId: l.productId,
        name: l.name,
        imageUrl: l.imageUrl,
        unitPriceCents: l.unitPriceCents,
        quantity: l.quantity,
        addons,
        ...(l.note ? { note: l.note } : {}),
      };
    });
    saveCart(tenantId, cart);
    setReady(true);
    if (!hasNotice) window.location.replace("/checkout");
  }, [tenantId, lines, hasNotice]);

  if (!hasNotice || !ready) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-[#071329] p-8 text-center text-white">
        <Loader2 className="h-8 w-8 animate-spin text-amber-400" />
        <p className="text-sm text-white/80">Separando o seu carrinho...</p>
      </main>
    );
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-[#071329] p-8 text-center text-white">
      <span className="flex h-16 w-16 items-center justify-center rounded-full bg-amber-500/20 text-amber-400">
        <ShoppingBag className="h-8 w-8" />
      </span>
      <h1 className="text-xl font-bold">Seu carrinho está pronto</h1>
      <p className="max-w-sm text-sm text-white/70">
        {dropped.length > 0
          ? `Não estão mais disponíveis agora: ${dropped.join(", ")}. `
          : ""}
        {adjusted ? "Alguns adicionais indisponíveis foram tirados. " : ""}
        O resto está do jeito que você deixou.
      </p>
      <a href="/checkout" className="rounded-2xl bg-[#F59E0B] px-6 py-3 font-bold text-[#0A2540]">
        Continuar para o pedido
      </a>
    </main>
  );
}
