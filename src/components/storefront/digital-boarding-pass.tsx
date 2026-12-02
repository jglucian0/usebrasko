"use client";

import { Minus, Plane, Plus } from "lucide-react";
import { useEffect, useState } from "react";

import type { CatalogProduct } from "@/core/schemas/product";
import { cn, formatCents } from "@/lib/utils";
import { scrollToElement } from "@/lib/smooth-scroll";

import { useCart } from "./cart-provider";
import { useHeroSync } from "./hero-sync";
import { brasiliaDayKey, pickDailyItem, type QuickOrderItem } from "./menu-bridge";
import type { CarouselCard } from "./passport-carousel";
import { ProductModal } from "./product-modal";
import { isOneTap } from "./upsell";

type Mode = "DELIVERY" | "PICKUP";

const MODES: { id: Mode; label: string }[] = [
  { id: "DELIVERY", label: "Entrega" },
  { id: "PICKUP", label: "Retirada" },
];

/**
 * Bilhete de embarque: rota no estilo IATA que acompanha o slide ativo do
 * carrossel. "Pedir este destino" abre o lanche daquele slide.
 */
export function DigitalBoardingPass({
  cards,
  storeOpen,
  route = { originCode: "MGA", originLabel: "Cozinha" },
  quickOrder,
}: {
  cards: CarouselCard[];
  storeOpen: boolean;
  /** Origem exibida no bilhete (código grande + rótulo). */
  route?: { originCode: string; originLabel: string };
  /** Com valor, o cartão vira o Pedido Rápido (produto sugerido + quantidade + Adicionar) em vez da rota ✈. */
  quickOrder?: { item: QuickOrderItem | null; candidates?: QuickOrderItem[] };
}) {
  const { index } = useHeroSync();
  const [mode, setMode] = useState<Mode>("DELIVERY");
  const [ordering, setOrdering] = useState<CatalogProduct | null>(null);

  const active = cards[index] ?? cards[0] ?? null;

  if (quickOrder) {
    return <QuickOrderPanel item={quickOrder.item} candidates={quickOrder.candidates} storeOpen={storeOpen} mode={mode} onModeChange={setMode} />;
  }

  return (
    <div className="relative mx-auto w-full max-w-[345px] max-md:w-[345px] max-md:max-w-full rounded-2xl md:mx-0 md:max-w-md border border-[#D4A03E]/30 bg-[#0A162B] text-white shadow-[0_18px_40px_rgba(0,0,0,0.45)]">
      {/* Costura interna tracejada, como a página de um passaporte */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-1.5 rounded-xl border border-dashed border-[#D4A03E]/20"
      />

      <div className="relative flex items-center gap-4 border-b border-dashed border-slate-700 px-6 py-5 max-md:gap-3 max-md:px-3 max-md:py-1.5">
        <div>
          <p className="font-display text-4xl font-bold leading-none tracking-wider max-md:text-2xl">{route.originCode}</p>
          <p className="mt-1.5 text-xs text-[#CBD5E1] max-md:mt-1">{route.originLabel}</p>
        </div>

        <div className="flex flex-1 items-center text-[#F59E0B]" aria-hidden="true">
          <span className="h-px flex-1 bg-slate-600" />
          <Plane className="mx-1.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span className="h-px flex-1 bg-slate-600" />
        </div>

        <div className="min-w-0 text-right" aria-live="polite">
          <p
            key={active?.destination.id}
            className="animate-in fade-in slide-in-from-bottom-2 font-display text-4xl font-bold leading-none tracking-wider text-[#F59E0B] duration-300 max-md:text-2xl"
          >
            {active?.destination.code ?? "---"}
          </p>
          <p
            key={`city-${active?.destination.id}`}
            className="mt-1.5 animate-in truncate text-xs max-md:mt-1 text-[#CBD5E1] duration-300 fade-in"
          >
            {active?.destination.city ?? ""}
          </p>
        </div>
      </div>


      {/* Parte inferior: modalidade + ações */}
      <div className="relative space-y-4 px-6 py-5 max-md:flex max-md:items-center max-md:justify-between max-md:gap-2 max-md:space-y-0 max-md:p-3 max-md:pt-2">
        <div role="radiogroup" aria-label="Modalidade do pedido" className="flex gap-6 max-md:shrink-0 max-md:gap-4">
          {MODES.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={mode === id}
              onClick={() => setMode(id)}
              className={cn(
                "border-b-2 pb-1 text-sm transition-colors duration-200",
                mode === id
                  ? "border-[#F59E0B] font-semibold text-[#F59E0B]"
                  : "border-transparent text-[#CBD5E1] hover:text-white",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Mobile: botão direto na mesma linha do seletor */}
        <button
          type="button"
          onClick={() =>
            active?.product
              ? setOrdering(active.product)
              : scrollToElement(document.getElementById("cardapio"))
          }
          className="rounded-lg bg-[#F59E0B] min-w-0 truncate px-3.5 py-2 text-sm font-semibold text-[#0A162B] transition active:scale-[0.97] md:hidden"
        >
          {active?.product ? `Pedir ${active.destination.city}` : "Explorar Cardápio"}
        </button>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 max-md:hidden">
          <button
            type="button"
            onClick={() =>
              scrollToElement(document.getElementById("cardapio"))
            }
            className="rounded-lg bg-[#F59E0B] px-5 py-2.5 max-md:px-4 max-md:py-2 text-sm font-semibold text-[#0A162B] transition duration-200 hover:bg-[#e08f0a] hover:shadow-md active:scale-[0.97]"
          >
            Explorar Cardápio
          </button>

          {active?.product ? (
            <button
              type="button"
              onClick={() => setOrdering(active.product)}
              className="text-sm font-medium text-[#CBD5E1] max-md:w-full max-md:text-center max-md:text-xs underline-offset-4 transition-colors duration-200 hover:text-white hover:underline active:opacity-70"
            >
              Pedir este destino →
            </button>
          ) : null}
        </div>
      </div>

      {ordering ? (
        <ProductModal
          key={ordering.id}
          product={ordering}
          storeOpen={storeOpen}
          onClose={() => setOrdering(null)}
        />
      ) : null}
    </div>
  );
}

/** Cartão do Pedido Rápido: produto sugerido da casa, quantidade e "Adicionar • R$" (modal quando há escolha obrigatória). */
function QuickOrderPanel({
  item: fallbackItem,
  candidates,
  storeOpen,
  mode,
  onModeChange,
}: {
  item: QuickOrderItem | null;
  candidates?: QuickOrderItem[];
  storeOpen: boolean;
  mode: Mode;
  onModeChange: (mode: Mode) => void;
}) {
  const { addLine } = useCart();
  /* A sugestão do dia é escolhida no navegador (dia de Brasília), então a página em cache nunca fica com a de ontem. */
  const [daily, setDaily] = useState<QuickOrderItem | null>(null);
  const candidatesKey = (candidates ?? []).map((c) => c.product.id).join(",");
  useEffect(() => {
    setDaily(pickDailyItem(candidates ?? [], brasiliaDayKey()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidatesKey]);
  const item = daily ?? fallbackItem;
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const [ordering, setOrdering] = useState<CatalogProduct | null>(null);

  useEffect(() => {
    if (!added) return;
    const t = setTimeout(() => setAdded(false), 1500);
    return () => clearTimeout(t);
  }, [added]);

  const goToMenu = () => scrollToElement(document.getElementById("cardapio"));
  const brandButton = "bg-[rgb(var(--brand-rgb))] text-[rgb(var(--brand-fg))] transition hover:brightness-105 active:scale-[0.97]";

  function add(product: CatalogProduct) {
    /* Loja fechada ou item com escolha obrigatória: o modal do produto cuida (aviso de loja fechada / complementos). */
    if (!storeOpen || !isOneTap(product)) {
      setOrdering(product);
      return;
    }
    addLine({
      productId: product.id,
      name: product.name,
      imageUrl: product.imageUrl,
      unitPriceCents: product.priceCents,
      quantity: qty,
      addons: [],
    });
    setAdded(true);
  }

  const modes = (
    <div role="radiogroup" aria-label="Modalidade do pedido" className="flex gap-6">
      {MODES.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={mode === id}
          onClick={() => onModeChange(id)}
          className={cn(
            "border-b-2 pb-1 text-sm transition-colors duration-200",
            mode === id ? "border-[rgb(var(--brand-rgb))] font-semibold text-white" : "border-transparent text-[#CBD5E1] hover:text-white",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );

  const step = "flex h-8 w-8 items-center justify-center rounded-full text-white transition hover:bg-white/15 disabled:opacity-30";

  return (
    <div
      data-testid="quick-order"
      className="relative mx-auto w-full max-w-[345px] max-md:w-[345px] max-md:max-w-full rounded-2xl md:mx-0 md:max-w-md border border-[#D4A03E]/30 bg-[#0A162B] text-white shadow-[0_18px_40px_rgba(0,0,0,0.45)]"
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-1.5 rounded-xl border border-dashed border-[#D4A03E]/20" />

      {item ? (
        <>
          <div className="relative space-y-1.5 border-b border-dashed border-slate-700 px-6 py-5 max-md:px-4 max-md:py-3">
            <span className="inline-block rounded-full bg-[rgb(var(--brand-rgb))] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.14em] text-[rgb(var(--brand-fg))]">
              Sugestão da casa
            </span>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-lg font-bold leading-tight text-white">{item.product.name}</p>
                <p className="mt-0.5 truncate text-xs text-[#CBD5E1]">{item.categoryName}</p>
              </div>
              <span data-testid="quick-order-price" className="shrink-0 text-base font-extrabold">
                {formatCents(item.product.priceCents)}
              </span>
            </div>
          </div>

          <div className="relative space-y-4 px-6 py-5 max-md:space-y-3 max-md:px-4 max-md:py-3">
            {modes}
            <div className="flex items-center gap-2">
              <div className="flex shrink-0 items-center rounded-full bg-white/10 p-0.5">
                <button type="button" aria-label="Diminuir quantidade" disabled={qty <= 1} onClick={() => setQty((q) => Math.max(1, q - 1))} className={step}>
                  <Minus className="h-4 w-4" />
                </button>
                <span data-testid="quick-order-qty" aria-live="polite" className="w-6 text-center text-sm font-bold">
                  {qty}
                </span>
                <button type="button" aria-label="Aumentar quantidade" disabled={qty >= 20} onClick={() => setQty((q) => Math.min(20, q + 1))} className={step}>
                  <Plus className="h-4 w-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => add(item.product)}
                className={cn("min-w-0 flex-1 truncate rounded-full px-4 py-2.5 text-sm font-extrabold", brandButton)}
              >
                {added ? "Adicionado ✓" : `Adicionar • ${formatCents(item.product.priceCents * qty)}`}
              </button>
            </div>
            <button type="button" onClick={goToMenu} className="text-xs font-semibold text-[#CBD5E1] underline-offset-4 transition hover:text-white hover:underline">
              Ver cardápio →
            </button>
          </div>
        </>
      ) : (
        <div className="relative space-y-4 px-6 py-5 max-md:px-4 max-md:py-3">
          {modes}
          <button type="button" onClick={goToMenu} className={cn("w-full rounded-full px-5 py-3 text-sm font-extrabold", brandButton)}>
            Ver Cardápio Completo
          </button>
        </div>
      )}

      {ordering ? <ProductModal key={ordering.id} product={ordering} storeOpen={storeOpen} onClose={() => setOrdering(null)} /> : null}
    </div>
  );
}
