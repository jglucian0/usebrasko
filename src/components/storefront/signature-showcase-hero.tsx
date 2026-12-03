"use client";

import { BookUser, ChevronLeft, ChevronRight, Clock, Minus, Plus, ShoppingBag, Wallet } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import type { PublicTenant } from "@/actions/storefront";
import { getProductDisplayPrice } from "@/core/menu/pricing";
import type { CatalogCategory } from "@/core/schemas/product";
import type { StoreStatus } from "@/core/store/opening-hours";
import {
  artGradient,
  artKindFor,
  fanSlots,
  fanTransform,
  formatMinOrder,
  heroCopy,
  pickShowcaseItems,
  showcasePalette,
  todayHoursLabel,
  type ShowcaseItem,
} from "@/core/storefront/hero";
import { SafeImage } from "@/components/ui/safe-image";
import { scrollToElement } from "@/lib/smooth-scroll";
import { cn, formatCents } from "@/lib/utils";

import { useCart } from "./cart-provider";
import { ProductArt } from "./product-art";
import { saveReceiveMode, readReceiveMode, type ReceiveMode } from "./receive-mode";
import { stepIndex } from "./featured";
import { isOneTap, pickUpsells } from "./upsell";
import { storefrontLinks } from "@/core/loyalty/storefront-links";

import { useCustomerFirstName } from "./use-customer";

const ProductModal = dynamic(() => import("./product-modal").then((m) => m.ProductModal), { ssr: false });

/* Textura sutil de papel/grão (ruído SVG), sem arquivo extra. */
const GRAIN =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0.55 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")";

const MODES: { id: ReceiveMode; label: string }[] = [
  { id: "DELIVERY", label: "Entrega" },
  { id: "PICKUP", label: "Retirada" },
];

const PILLARS = [
  { title: "Feito na Hora", text: "Ingredientes frescos e preparados no dia" },
  { title: "Retirada Sem Fila", text: "Peça online e retire rápido no balcão" },
  { title: "Entrega Local", text: "Receba com agilidade na sua porta" },
] as const;

function goToMenu() {
  scrollToElement(document.getElementById("cardapio"));
}

/** Rótulo artesanal de um destaque: foto (ou ilustração elegante sem foto), nome, categoria, preço e "+ Adicionar". */
function ShowcaseCard({
  item,
  variant,
  primaryColor,
  interactive,
  onAdd,
}: {
  item: ShowcaseItem;
  variant: number;
  primaryColor: string;
  /** Só o card central age; os laterais apenas levam o foco ao serem clicados. */
  interactive: boolean;
  onAdd: (item: ShowcaseItem) => void;
}) {
  const { product, categoryName } = item;
  const price = getProductDisplayPrice(product);
  const kind = artKindFor(categoryName, product.name);
  const art = (
    <div
      data-testid="showcase-fallback"
      data-art={kind}
      className="flex h-full w-full items-center justify-center"
      style={{ backgroundImage: artGradient(primaryColor, variant) }}
    >
      <ProductArt kind={kind} className="h-24 w-24 text-white/80" />
    </div>
  );

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-3xl border border-white/15 bg-[#F7F3EA] text-[#1E2A20] shadow-[0_24px_50px_rgba(0,0,0,0.45)]">
      <div className="relative h-[52%] overflow-hidden">
        {product.imageUrl ? (
          <SafeImage src={product.imageUrl} alt={product.name} className="h-full w-full object-cover" fallback={art} />
        ) : (
          art
        )}
        <span className="absolute left-3 top-3 rounded-full bg-[#F7F3EA]/95 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#3B4A3A]">
          Produção Artesanal
        </span>
      </div>
      <div className="flex flex-1 flex-col justify-between p-4">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#6B7A62]">{categoryName}</p>
          <h3 className="mt-1 line-clamp-2 font-serif text-xl font-bold leading-tight">{product.name}</h3>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="text-lg font-extrabold">{price.from ? <span className="mr-1 text-xs font-semibold text-[#6B7A62]">a partir de</span> : null}{formatCents(price.cents)}</span>
          <button
            type="button"
            tabIndex={interactive ? 0 : -1}
            onClick={() => onAdd(item)}
            className="inline-flex items-center gap-1 rounded-full bg-[rgb(var(--brand-rgb))] px-3 py-1.5 text-xs font-bold text-[rgb(var(--brand-fg))] transition hover:brightness-105 active:scale-95"
          >
            <Plus className="h-3.5 w-3.5" /> Adicionar
          </button>
        </div>
      </div>
    </div>
  );
}

/** Pedido expresso do destaque atual: quantidade + "Adicionar • R$" (abre o modal se houver escolha obrigatória). */
function QuickOrder({ item, onAdd }: { item: ShowcaseItem; onAdd: (item: ShowcaseItem, quantity: number) => boolean }) {
  const { product, categoryName } = item;
  const price = getProductDisplayPrice(product);
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);

  useEffect(() => {
    if (!added) return;
    const t = setTimeout(() => setAdded(false), 1500);
    return () => clearTimeout(t);
  }, [added]);

  const step = "flex h-8 w-8 items-center justify-center rounded-full text-white transition hover:bg-white/15 disabled:opacity-30";

  return (
    <div data-testid="quick-order" className="mt-3 rounded-xl border border-white/10 bg-black/20 p-3">
      <span className="inline-block rounded-full bg-[rgb(var(--brand-rgb))] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.14em] text-[rgb(var(--brand-fg))]">
        Sugestão da casa
      </span>
      <div className="mt-2 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-serif text-lg font-bold leading-tight">{product.name}</p>
          <p className="mt-0.5 line-clamp-1 text-xs text-white/60">{product.description?.trim() || categoryName}</p>
        </div>
        <span data-testid="quick-order-price" className="shrink-0 text-base font-extrabold">
          {price.from ? <span className="mr-1 text-[11px] font-semibold text-white/60">a partir de</span> : null}
          {formatCents(price.cents)}
        </span>
      </div>

      <div className="mt-3 flex items-center gap-2">
        <div className="flex shrink-0 items-center rounded-full bg-white/10 p-0.5">
          <button type="button" aria-label="Diminuir quantidade" disabled={qty <= 1} onClick={() => setQty((q) => Math.max(1, q - 1))} className={step}>
            <Minus className="h-4 w-4" />
          </button>
          <span data-testid="quick-order-qty" aria-live="polite" className="w-6 text-center text-sm font-bold">{qty}</span>
          <button type="button" aria-label="Aumentar quantidade" disabled={qty >= 20} onClick={() => setQty((q) => Math.min(20, q + 1))} className={step}>
            <Plus className="h-4 w-4" />
          </button>
        </div>
        <button
          type="button"
          onClick={() => setAdded(onAdd(item, qty))}
          className="min-w-0 flex-1 rounded-full bg-[rgb(var(--brand-rgb))] px-4 py-2.5 text-sm font-extrabold text-[rgb(var(--brand-fg))] transition hover:brightness-105 active:scale-[0.98]"
        >
          {added ? "Adicionado ✓" : `Adicionar • ${formatCents(product.priceCents * qty)}`}
        </button>
      </div>

      <button type="button" onClick={goToMenu} className="mt-2 text-xs font-semibold text-white/80 transition hover:text-white">
        Ver cardápio completo →
      </button>
    </div>
  );
}

/**
 * Hero "Vitrine Assinatura": topbar integrada, copy editorial + card de pedido rápido e um leque interativo de 3 cards
 * com os destaques da casa. É o tema padrão das lojas (STANDARD_SHOWCASE); o hero de viagem é outro.
 */
export function SignatureShowcaseHero({
  tenant,
  store,
  categories,
}: {
  tenant: PublicTenant;
  store: StoreStatus;
  categories: CatalogCategory[];
}) {
  const { count, hydrated, openCart, addLine } = useCart();
  const firstName = useCustomerFirstName();

  const palette = useMemo(() => showcasePalette(tenant.primaryColor), [tenant.primaryColor]);
  const copy = heroCopy(tenant, tenant.brand);
  const hours = todayHoursLabel(tenant.openingHours);
  const items = useMemo(() => pickShowcaseItems(categories), [categories]);
  const upsells = useMemo(() => pickUpsells(categories), [categories]);

  const [active, setActive] = useState(0);
  const [mode, setMode] = useState<ReceiveMode>("DELIVERY");
  const [ordering, setOrdering] = useState<ShowcaseItem | null>(null);

  useEffect(() => {
    const saved = readReceiveMode(tenant.id);
    if (saved && (tenant.hasPhysicalAddress !== false || saved === "DELIVERY")) setMode(saved);
  }, [tenant.id, tenant.hasPhysicalAddress]);

  function chooseMode(next: ReceiveMode) {
    setMode(next);
    saveReceiveMode(tenant.id, next);
  }

  function addFromCard(item: ShowcaseItem, quantity = 1) {
    /* Item sem escolha obrigatória entra direto na sacola; os demais abrem o modal para montar. */
    if (!isOneTap(item.product)) {
      setOrdering(item);
      return false;
    }
    addLine({
      productId: item.product.id,
      name: item.product.name,
      imageUrl: item.product.imageUrl,
      unitPriceCents: item.product.priceCents,
      quantity,
      addons: [],
    });
    return true;
  }

  /* O pedido rápido acompanha o card central do leque. */
  const featured = items.length > 0 ? items[Math.min(active, items.length - 1)] : null;

  const slots = fanSlots(items.length, active);
  const glass =
    "relative inline-flex h-10 items-center justify-center gap-2 rounded-full bg-white/10 px-3.5 text-sm font-semibold text-white backdrop-blur-md transition hover:bg-white/20 active:scale-95";

  return (
    <section
      aria-label={`Vitrine de ${tenant.name}`}
      data-testid="signature-hero"
      className="relative isolate min-h-[540px] overflow-hidden text-white"
      style={{ backgroundColor: palette.base }}
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10" style={{ backgroundImage: palette.glow }} />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 opacity-[0.07] mix-blend-overlay"
        style={{ backgroundImage: GRAIN }}
      />

      <div className="mx-auto flex min-h-[540px] max-w-6xl flex-col px-4">
        {/* Topbar integrada */}
        <header className="flex items-center justify-between gap-3 py-4">
          <Link href="/" className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white p-1">
              <SafeImage
                src={tenant.logoUrl}
                alt={`Logo de ${tenant.name}`}
                className="h-full w-full rounded-full object-contain"
                fallback={<span className="text-lg font-extrabold text-[rgb(var(--brand-rgb))]">{tenant.name.trim().charAt(0).toUpperCase() || "?"}</span>}
              />
            </span>
            <span className="truncate text-sm font-bold sm:text-base">{tenant.name}</span>
          </Link>

          <nav className="hidden items-center gap-8 md:flex">
            <button type="button" onClick={goToMenu} className="text-sm font-medium text-white/80 transition hover:text-white">
              Cardápio
            </button>
            {storefrontLinks({ loyaltyEnabled: tenant.moduleMarketing !== false, loyaltyName: tenant.loyaltyProgramName })
              .filter((link) => link.href === "/milhas")
              .map((link) => (
                <Link key={link.href} href={link.href} className="text-sm font-medium text-white/80 transition hover:text-white">
                  {link.label}
                </Link>
              ))}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <span
              data-testid="hero-status"
              data-open={store.isOpen ? "true" : "false"}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold",
                store.isOpen ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300" : "border-red-400/40 bg-red-500/15 text-red-300",
              )}
            >
              <span aria-hidden="true">●</span> {store.isOpen ? "Aberto" : "Fechado"}
            </span>
            <Link href="/meus-pedidos" className={cn(glass, "max-sm:w-10 max-sm:px-0")} aria-label={firstName ? `Olá, ${firstName}` : "Entrar"}>
              <BookUser className="h-4 w-4" strokeWidth={1.75} />
              <span className="max-w-[6.5rem] truncate max-sm:hidden">{firstName ? `Olá, ${firstName}` : "Minha Conta"}</span>
            </Link>
            <button
              type="button"
              onClick={openCart}
              aria-label={`Abrir sacola${hydrated && count > 0 ? ` com ${count} item(ns)` : ""}`}
              className={cn(glass, "w-10 px-0")}
            >
              <ShoppingBag className="h-5 w-5" strokeWidth={1.75} />
              {hydrated && count > 0 ? (
                <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[rgb(var(--brand-rgb))] px-1 text-[11px] font-extrabold text-[rgb(var(--brand-fg))]">
                  {count}
                </span>
              ) : null}
            </button>
          </div>
        </header>

        <div className="grid flex-1 items-center gap-10 py-6 lg:grid-cols-2">
          {/* Coluna esquerda: copy editorial + pedido rápido */}
          <div className="min-w-0">
            {copy.badge ? (
              <p data-testid="hero-badge" className="inline-block rounded-full border border-white/20 bg-white/5 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/80">
                {copy.badge}
              </p>
            ) : null}
            <h1 className="mt-4 text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-5xl">{copy.title}</h1>
            <p className="mt-4 max-w-lg text-base leading-relaxed text-white/70">{copy.subtitle}</p>

            <div className="mt-6 max-w-md rounded-2xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur-md">
              <dl className="grid grid-cols-2 gap-3 border-b border-dashed border-white/15 pb-3">
                <div className="flex items-start gap-2">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-white/60" />
                  <div>
                    <dt className="text-[11px] uppercase tracking-wider text-white/50">Horário</dt>
                    <dd data-testid="hero-hours" className="text-sm font-semibold">{hours ?? "—"}</dd>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Wallet className="mt-0.5 h-4 w-4 shrink-0 text-white/60" />
                  <div>
                    <dt className="text-[11px] uppercase tracking-wider text-white/50">Pedido mínimo</dt>
                    <dd data-testid="hero-min-order" className="text-sm font-semibold">{formatMinOrder(tenant.minOrderCents)}</dd>
                  </div>
                </div>
              </dl>

              <div role="radiogroup" aria-label="Como você quer receber" className="mt-3 grid grid-cols-2 gap-1 rounded-full bg-black/25 p-1">
                {MODES.filter((m) => tenant.hasPhysicalAddress !== false || m.id === "DELIVERY").map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    role="radio"
                    aria-checked={mode === m.id}
                    onClick={() => chooseMode(m.id)}
                    className={cn(
                      "rounded-full py-2 text-sm font-semibold transition",
                      mode === m.id ? "bg-white text-[#1E2A20] shadow" : "text-white/70 hover:text-white",
                    )}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {featured ? (
                <QuickOrder key={featured.product.id} item={featured} onAdd={addFromCard} />
              ) : (
                <div className="mt-3">
                  <button
                    type="button"
                    onClick={goToMenu}
                    className="w-full rounded-full bg-[rgb(var(--brand-rgb))] px-5 py-3 text-sm font-extrabold text-[rgb(var(--brand-fg))] transition hover:brightness-105 active:scale-[0.98]"
                  >
                    Explorar Cardápio
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Coluna direita: leque "Destaques da Casa" */}
          {items.length > 0 ? (
            <div className="min-w-0">
              <div className="relative mx-auto h-[360px] w-full max-w-[460px] sm:h-[400px]" data-testid="fan">
                {slots.map(({ index, slot }) => (
                  <div
                    key={items[index].product.id}
                    data-testid={`fan-${slot}`}
                    data-index={index}
                    onClick={slot === "center" ? undefined : () => setActive(index)}
                    role={slot === "center" ? undefined : "button"}
                    aria-label={slot === "center" ? undefined : `Ver ${items[index].product.name}`}
                    className={cn(
                      "absolute left-1/2 top-0 h-full w-[62%] max-w-[260px] transition-transform duration-500 ease-out",
                      slot === "center" ? "z-10" : "z-0 cursor-pointer opacity-90 hover:opacity-100",
                    )}
                    style={{ transform: `translateX(-50%) ${fanTransform(slot)}` }}
                  >
                    <ShowcaseCard
                      item={items[index]}
                      variant={index}
                      primaryColor={tenant.primaryColor}
                      interactive={slot === "center"}
                      onAdd={addFromCard}
                    />
                  </div>
                ))}
              </div>

              <div className="mt-4 flex items-center justify-center gap-4 text-sm font-semibold text-white/80">
                <button
                  type="button"
                  aria-label="Destaque anterior"
                  disabled={active === 0}
                  onClick={() => setActive((i) => stepIndex(i, -1, items.length))}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 transition hover:bg-white/10 disabled:opacity-30"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span>Destaques da Casa</span>
                <button
                  type="button"
                  aria-label="Próximo destaque"
                  disabled={active >= items.length - 1}
                  onClick={() => setActive((i) => stepIndex(i, 1, items.length))}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 transition hover:bg-white/10 disabled:opacity-30"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          ) : null}
        </div>

        {/* Pilares */}
        <ul className="grid grid-cols-3 gap-3 border-t border-white/10 py-4 text-center sm:gap-6">
          {PILLARS.filter((p) => tenant.hasPhysicalAddress !== false || p.title !== "Retirada Sem Fila").map((p) => (
            <li key={p.title}>
              <p className="text-xs font-bold sm:text-sm">{p.title}</p>
              <p className="mt-0.5 hidden text-xs text-white/55 sm:block">{p.text}</p>
            </li>
          ))}
        </ul>
      </div>

      {ordering ? (
        <ProductModal
          key={ordering.product.id}
          product={ordering.product}
          storeOpen={store.isOpen}
          categoryName={ordering.categoryName}
          upsells={upsells}
          onClose={() => setOrdering(null)}
        />
      ) : null}
    </section>
  );
}
