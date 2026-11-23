"use client";

import { Check, ChevronLeft, ChevronRight, Plus, Star } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { getProductDisplayPrice } from "@/core/menu/pricing";
import type { CatalogProduct } from "@/core/schemas/product";
import { productImageAlt } from "@/lib/site";
import { cn, formatCents } from "@/lib/utils";

import { useCart } from "./cart-provider";
import { LOOP_COPIES, canLoop, loopShift, stepIndex } from "./carousel-loop";
import { isOneTap } from "./upsell";

function FeaturedCard({
  product,
  priority,
  clone = false,
  onSelect,
}: {
  product: CatalogProduct;
  priority: boolean;
  /** Cópia do loop infinito: escondida de leitores de tela e fora da ordem de tabulação. */
  clone?: boolean;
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
    <li aria-hidden={clone || undefined} className="w-[78vw] shrink-0 snap-start sm:w-[290px]">
      <div className="group overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        <button type="button" tabIndex={clone ? -1 : undefined} onClick={() => onSelect(product)} className="block w-full text-left">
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
              Destaque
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
            tabIndex={clone ? -1 : undefined}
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
const SETTLE_MS = 140;

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

type Drag = { startX: number; startScroll: number; lastX: number; lastT: number; velocity: number; moved: boolean };

/**
 * Carrossel horizontal infinito dos produtos em destaque (topo do /cardapio, alinhado ao conteúdo).
 * A lista é renderizada em 3 cópias e o scroll é recentralizado na do meio quando para (o deslocamento é
 * exatamente a largura de um conjunto, então não há salto visível). Scroll nativo com snap (toque/trackpad),
 * setas e arrastar com o mouse; setas e o fim do arrasto animam por requestAnimationFrame, sem depender da
 * configuração de animações do sistema (que no Windows desliga o scroll suave nativo).
 */
export function FeaturedCarousel({
  products,
  onSelect,
}: {
  products: CatalogProduct[];
  onSelect: (product: CatalogProduct) => void;
}) {
  const count = products.length;
  const loop = canLoop(count);
  const trackRef = useRef<HTMLUListElement>(null);
  const frameRef = useRef<number | null>(null);
  const settleRef = useRef<number | undefined>(undefined);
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

  /* Reposicionamento sempre instantâneo (nunca animado, mesmo com scroll-behavior: smooth herdado). */
  function jumpTo(el: HTMLUListElement, left: number) {
    el.scrollTo({ left, behavior: "instant" });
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

  /* Loop: se parou numa cópia das pontas, volta à do meio somando/subtraindo a largura de um conjunto. */
  function recenter() {
    const el = trackRef.current;
    if (!el || !loop || frameRef.current !== null || dragRef.current?.moved) return;
    const shift = loopShift(nearestIndex(el), count);
    if (shift === 0) return;
    const setWidth =
      (el.children[count] as HTMLElement).getBoundingClientRect().left -
      (el.children[0] as HTMLElement).getBoundingClientRect().left;
    jumpTo(el, el.scrollLeft + shift * setWidth);
    targetIndexRef.current = nearestIndex(el);
  }

  function updateEdges() {
    const el = trackRef.current;
    if (!el) return;
    if (!loop) setEdges({ start: el.scrollLeft <= 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });
  }

  function handleScroll() {
    updateEdges();
    /* Recentraliza só quando o scroll assenta (inclui a inércia nativa do toque/trackpad): evento `scrollend`;
       onde ele não existe (Safari), um timer depois do último scroll faz o mesmo. */
    if ("onscrollend" in (window as Window & { onscrollend?: unknown })) return;
    window.clearTimeout(settleRef.current);
    settleRef.current = window.setTimeout(recenter, SETTLE_MS);
  }

  /* Começa na cópia do meio (visualmente igual ao início da lista) e refaz isso se a largura mudar. */
  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const place = () => {
      if (loop) jumpTo(el, cardTarget(el, count));
      targetIndexRef.current = nearestIndex(el);
      updateEdges();
    };
    place();
    window.addEventListener("resize", place);
    el.addEventListener("scrollend", recenter);
    return () => {
      window.removeEventListener("resize", place);
      el.removeEventListener("scrollend", recenter);
      window.clearTimeout(settleRef.current);
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, loop]);

  function animateTo(target: number) {
    const el = trackRef.current;
    if (!el) return;
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);

    const from = el.scrollLeft;
    const distance = target - from;
    if (Math.abs(distance) < 1) {
      el.style.scrollSnapType = "none";
      jumpTo(el, target);
      recenter();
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
        /* Reposiciona o clone ainda com o snap desligado e só então o religa: sem briga com o snap. */
        recenter();
        el.style.scrollSnapType = "";
      }
    };
    frameRef.current = requestAnimationFrame(step);
  }

  function scrollByCard(direction: 1 | -1) {
    const el = trackRef.current;
    if (!el) return;
    const animating = frameRef.current !== null;
    if (!animating) recenter();
    const base = animating ? targetIndexRef.current : nearestIndex(el);
    const next = stepIndex(base, direction, el.children.length);
    targetIndexRef.current = next;
    animateTo(cardTarget(el, next));
  }

  /* Arrastar com o mouse (toque e trackpad já rolam nativamente). */
  function handlePointerDown(event: React.PointerEvent<HTMLUListElement>) {
    const el = trackRef.current;
    if (!el || event.pointerType !== "mouse" || event.button !== 0) return;
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
      el.style.scrollSnapType = "";
    }
    recenter();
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

  if (count === 0) return null;

  const copies = loop ? LOOP_COPIES : 1;
  const showPrev = loop || !edges.start;
  const showNext = loop || !edges.end;

  const arrow =
    "absolute top-1/2 z-10 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white text-[#0A2540] shadow-md ring-1 ring-slate-200 transition-opacity md:flex md:opacity-0 md:group-hover/carousel:opacity-100";

  return (
    <section aria-labelledby="featured-title" className="mx-auto max-w-5xl px-4 pb-3 pt-5">
      <h2
        id="featured-title"
        className="flex items-center gap-2 font-display text-xl font-bold uppercase tracking-wide text-[#0A2540]"
      >
        <Star className="h-5 w-5 fill-[#F59E0B] text-[#F59E0B]" aria-hidden />
        Destaques da Casa
      </h2>
      <div className="group/carousel relative mt-3">
        {showPrev ? (
          <button type="button" aria-label="Anterior" onClick={() => scrollByCard(-1)} className={cn(arrow, "left-2")}>
            <ChevronLeft className="h-5 w-5" />
          </button>
        ) : null}
        {/* Mobile: sangra até a borda da tela (peek do próximo card). md+: recorta exatamente no limite do conteúdo. */}
        <ul
          ref={trackRef}
          onScroll={handleScroll}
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
            "md:cursor-grab md:select-none",
            dragging && "md:cursor-grabbing",
          )}
        >
          {Array.from({ length: copies }, (_, copy) =>
            products.map((product, index) => (
              <FeaturedCard
                key={`${copy}-${product.id}`}
                product={product}
                priority={copy <= 1 && index < 2}
                clone={loop && copy !== 1}
                onSelect={onSelect}
              />
            )),
          )}
        </ul>
        {showNext ? (
          <button type="button" aria-label="Próximo" onClick={() => scrollByCard(1)} className={cn(arrow, "right-2")}>
            <ChevronRight className="h-5 w-5" />
          </button>
        ) : null}
      </div>
    </section>
  );
}
