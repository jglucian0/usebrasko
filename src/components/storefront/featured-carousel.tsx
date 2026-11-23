"use client";

import { Check, ChevronLeft, ChevronRight, Plus, Star } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { getProductDisplayPrice } from "@/core/menu/pricing";
import type { CatalogProduct } from "@/core/schemas/product";
import { productImageAlt } from "@/lib/site";
import { cn, formatCents } from "@/lib/utils";

import { useCart } from "./cart-provider";
import { featuredLayout, stepIndex } from "./featured";
import { isOneTap } from "./upsell";

function FeaturedCard({
  product,
  priority,
  fluid,
  onSelect,
}: {
  product: CatalogProduct;
  priority: boolean;
  /** Layout estático (3 ou 4 itens): no desktop o card ocupa a coluna inteira em vez de ter 290px fixos. */
  fluid: boolean;
  onSelect: (product: CatalogProduct) => void;
}) {
  const { addLine } = useCart();
  const price = getProductDisplayPrice(product);
  const [justAdded, setJustAdded] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  /* Mesmo fluxo dos cards do cardápio: sem escolha obrigatória entra direto na sacola; senão abre o modal. */
  function handleAdd() {
    if (!isOneTap(product)) {
      onSelect(product);
      return;
    }
    addLine({
      productId: product.id,
      name: product.name,
      imageUrl: product.imageUrl,
      unitPriceCents: product.priceCents,
      quantity: 1,
      addons: [],
    });
    setJustAdded(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setJustAdded(false), 900);
  }

  return (
    <li className={cn("w-[78vw] shrink-0 snap-start sm:w-[290px]", fluid && "md:w-auto md:min-w-0")}>
      <div className="group h-full overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        <button type="button" onClick={() => onSelect(product)} className="block w-full text-left">
          <div className="relative aspect-[4/3] overflow-hidden bg-[#E2E8F0]">
            {product.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                draggable={false}
                src={product.imageUrl}
                alt={productImageAlt(product.name, product.description, false)}
                width={290}
                height={218}
                loading={priority ? "eager" : "lazy"}
                fetchPriority={priority ? "high" : "auto"}
                decoding="async"
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
            ) : null}
            <span className="absolute left-2.5 top-2.5 rounded-full bg-white/90 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#0A2540] shadow-sm backdrop-blur-sm">
              Mais pedido
            </span>
          </div>
          <div className="space-y-0.5 px-3 pt-2.5">
            <h3 className="line-clamp-1 text-base font-semibold text-[#0A2540]">{product.name}</h3>
            {product.description ? (
              <p className="line-clamp-1 text-xs text-[#475569]">{product.description}</p>
            ) : null}
          </div>
        </button>
        <div className="flex items-center justify-between gap-2 px-3 pb-3 pt-2">
          <span className="text-base font-extrabold text-[#0A2540]">
            {price.from ? <span className="mr-1 text-[11px] font-semibold text-[#475569]">a partir de</span> : null}
            {formatCents(price.cents)}
          </span>
          <button
            type="button"
            onClick={handleAdd}
            aria-label={isOneTap(product) ? `Adicionar ${product.name} à sacola` : `Escolher opções de ${product.name}`}
            className={cn(
              "flex h-8 items-center gap-1 rounded-full px-3 text-xs font-bold text-[#0A2540] shadow-sm transition active:scale-95",
              justAdded ? "bg-emerald-500 text-white" : "bg-[#F59E0B]",
            )}
          >
            {justAdded ? <Check className="h-4 w-4" strokeWidth={3} /> : <Plus className="h-4 w-4" strokeWidth={2.5} />}
            {justAdded ? "Adicionado" : "Adicionar"}
          </button>
        </div>
      </div>
    </li>
  );
}

const SCROLL_MS = 320;
const DRAG_THRESHOLD_PX = 5;

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

type Drag = { startX: number; startScroll: number; lastX: number; lastT: number; velocity: number; moved: boolean };

/**
 * "Mais pedidos" no topo do /cardapio, alinhado ao conteúdo. O layout depende de quantos itens há
 * (ver featuredLayout): até 2, nada; 3 ou 4, cards lado a lado e fixos; 5 ou mais, carrossel (não infinito).
 * No carrossel: scroll nativo com snap (toque/trackpad), setas e arrastar com o mouse; setas e o fim do arrasto
 * animam por requestAnimationFrame, sem depender da configuração de animações do sistema.
 */
export function FeaturedCarousel({
  products,
  onSelect,
}: {
  products: CatalogProduct[];
  onSelect: (product: CatalogProduct) => void;
}) {
  const layout = featuredLayout(products.length);
  const isCarousel = layout === "carousel";
  const trackRef = useRef<HTMLUListElement>(null);
  const frameRef = useRef<number | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const suppressClickRef = useRef(false);
  /* Card de destino da animação em curso (cliques seguidos avançam a partir dele, não de uma posição intermediária). */
  const targetIndexRef = useRef(0);
  const [edges, setEdges] = useState({ start: true, end: false });
  const [dragging, setDragging] = useState(false);

  /* scrollLeft em que o card `index` encosta no início da área visível (respeitando o scroll-padding). */
  function cardTarget(el: HTMLUListElement, index: number): number {
    const card = el.children[index] as HTMLElement | undefined;
    if (!card) return el.scrollLeft;
    const padding = parseFloat(getComputedStyle(el).scrollPaddingLeft) || 0;
    /* getBoundingClientRect mantém a fração de pixel (offsetLeft arredonda), igual ao ponto de snap do navegador. */
    const left = card.getBoundingClientRect().left - el.getBoundingClientRect().left + el.scrollLeft - padding;
    return Math.min(Math.max(0, left), el.scrollWidth - el.clientWidth);
  }

  function nearestIndex(el: HTMLUListElement, from = el.scrollLeft): number {
    let best = 0;
    let bestDistance = Infinity;
    for (let i = 0; i < el.children.length; i++) {
      const distance = Math.abs(cardTarget(el, i) - from);
      if (distance < bestDistance) {
        best = i;
        bestDistance = distance;
      }
    }
    return best;
  }

  /* Posicionamento programático sempre instantâneo (nunca animado, mesmo com scroll-behavior: smooth herdado). */
  function jumpTo(el: HTMLUListElement, left: number) {
    el.scrollTo({ left, behavior: "instant" });
  }

  function updateEdges() {
    const el = trackRef.current;
    if (!el || !isCarousel) return;
    setEdges({ start: el.scrollLeft <= 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });
  }

  useEffect(() => {
    updateEdges();
    window.addEventListener("resize", updateEdges);
    return () => {
      window.removeEventListener("resize", updateEdges);
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products.length]);

  function animateTo(target: number) {
    const el = trackRef.current;
    if (!el) return;
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);

    const from = el.scrollLeft;
    const distance = target - from;
    if (Math.abs(distance) < 1) {
      jumpTo(el, target);
      el.style.scrollSnapType = "";
      return;
    }

    /* O snap re-encaixaria a cada frame e brigaria com a animação: desliga durante e religa no fim. */
    el.style.scrollSnapType = "none";
    const startedAt = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / SCROLL_MS);
      jumpTo(el, from + distance * easeOutCubic(progress));
      if (progress < 1) {
        frameRef.current = requestAnimationFrame(step);
      } else {
        frameRef.current = null;
        jumpTo(el, target);
        el.style.scrollSnapType = "";
      }
    };
    frameRef.current = requestAnimationFrame(step);
  }

  function scrollByCard(direction: 1 | -1) {
    const el = trackRef.current;
    if (!el) return;
    const base = frameRef.current !== null ? targetIndexRef.current : nearestIndex(el);
    const next = stepIndex(base, direction, el.children.length);
    targetIndexRef.current = next;
    animateTo(cardTarget(el, next));
  }

  /* Arrastar com o mouse (toque e trackpad já rolam nativamente). */
  function handlePointerDown(event: React.PointerEvent<HTMLUListElement>) {
    const el = trackRef.current;
    if (!el || !isCarousel || event.pointerType !== "mouse" || event.button !== 0) return;
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
      el.style.scrollSnapType = "";
    }
    dragRef.current = {
      startX: event.clientX,
      startScroll: el.scrollLeft,
      lastX: event.clientX,
      lastT: performance.now(),
      velocity: 0,
      moved: false,
    };
  }

  function handlePointerMove(event: React.PointerEvent<HTMLUListElement>) {
    const el = trackRef.current;
    const drag = dragRef.current;
    if (!el || !drag) return;

    const dx = event.clientX - drag.startX;
    if (!drag.moved) {
      if (Math.abs(dx) < DRAG_THRESHOLD_PX) return;
      drag.moved = true;
      el.style.scrollSnapType = "none";
      el.setPointerCapture(event.pointerId);
      setDragging(true);
    }

    const now = performance.now();
    const dt = Math.max(1, now - drag.lastT);
    drag.velocity = 0.8 * drag.velocity + 0.2 * ((event.clientX - drag.lastX) / dt);
    drag.lastX = event.clientX;
    drag.lastT = now;
    jumpTo(el, drag.startScroll - dx);
  }

  function finishDrag(event: React.PointerEvent<HTMLUListElement>) {
    const el = trackRef.current;
    const drag = dragRef.current;
    dragRef.current = null;
    if (!el || !drag?.moved) return;

    if (el.hasPointerCapture(event.pointerId)) el.releasePointerCapture(event.pointerId);
    setDragging(false);
    suppressClickRef.current = true;
    window.setTimeout(() => (suppressClickRef.current = false), 0);

    /* Inércia curta: projeta o movimento (~180ms) e termina no card mais próximo. */
    const projected = el.scrollLeft - drag.velocity * 180;
    const next = nearestIndex(el, projected);
    targetIndexRef.current = next;
    animateTo(cardTarget(el, next));
  }

  if (layout === "hidden") return null;

  const arrow =
    "absolute top-1/2 z-10 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white text-[#0A2540] shadow-md ring-1 ring-slate-200 transition-opacity md:flex md:opacity-0 md:group-hover/carousel:opacity-100";

  return (
    <section aria-labelledby="featured-title" className="mx-auto max-w-5xl px-4 pb-3 pt-5">
      <h2
        id="featured-title"
        className="flex items-center gap-2 font-display text-xl font-bold uppercase tracking-wide text-[#0A2540]"
      >
        <Star className="h-5 w-5 fill-[#F59E0B] text-[#F59E0B]" aria-hidden />
        Mais pedidos
      </h2>
      <div className="group/carousel relative mt-3">
        {isCarousel && !edges.start ? (
          <button type="button" aria-label="Anterior" onClick={() => scrollByCard(-1)} className={cn(arrow, "left-2")}>
            <ChevronLeft className="h-5 w-5" />
          </button>
        ) : null}
        {/* Mobile: sangra até a borda da tela (peek do próximo card) e rola na horizontal.
            md+: carrossel recorta no limite do conteúdo; 3 ou 4 itens viram uma grade fixa de colunas iguais. */}
        <ul
          ref={trackRef}
          onScroll={updateEdges}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          onClickCapture={(event) => {
            if (suppressClickRef.current) {
              event.preventDefault();
              event.stopPropagation();
            }
          }}
          className={cn(
            "no-scrollbar scroll-auto relative -mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 scroll-px-4 md:mx-0 md:px-0 md:scroll-px-0",
            isCarousel
              ? "md:cursor-grab md:select-none"
              : cn("md:grid md:snap-none md:overflow-visible", layout === "static-3" ? "md:grid-cols-3" : "md:grid-cols-4"),
            dragging && "md:cursor-grabbing",
          )}
        >
          {products.map((product, index) => (
            <FeaturedCard key={product.id} product={product} priority={index < 2} fluid={!isCarousel} onSelect={onSelect} />
          ))}
        </ul>
        {isCarousel && !edges.end ? (
          <button type="button" aria-label="Próximo" onClick={() => scrollByCard(1)} className={cn(arrow, "right-2")}>
            <ChevronRight className="h-5 w-5" />
          </button>
        ) : null}
      </div>
    </section>
  );
}
