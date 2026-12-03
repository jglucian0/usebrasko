"use client";

import { BadgeCheck, Globe2, Search, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FunnelVisit } from "@/components/analytics/funnel-visit";
import { funnelEvent } from "@/lib/track";

import { comboSections } from "@/core/menu/combo-sections";
import type { CatalogCategory, CatalogProduct } from "@/core/schemas/product";
import { cn, normalizeSearch } from "@/lib/utils";
import { MENU_CATEGORY_EVENT, MENU_SEARCH_EVENT } from "./menu-bridge";
import { centerInContainer, scrollToElement } from "@/lib/smooth-scroll";

import { useCart } from "./cart-provider";
import {
  DESTINATIONS,
  matchDestinations,
  PASSPORT_SELECT_EVENT,
  type Destination,
} from "./destinations";
import { FeaturedCarousel } from "./featured-carousel";
import { pickFeatured } from "./featured";
import { PassportStamp } from "./passport-stamp";
import { ProductCard } from "./product-card";

/* Fora do JS inicial: o modal só monta ao tocar num produto (chunk pré-buscado quando o navegador está ocioso). */
const loadProductModal = () => import("./product-modal").then((m) => m.ProductModal);
const ProductModal = dynamic(loadProductModal, { ssr: false });
import { pickBestSellers, pickUpsells } from "./upsell";
import { useStoreIdentity } from "./store-identity";

export function Menu({
  categories,
  storeOpen,
  showFeatured = false,
  belowFold = false,
  compactHero = false,
  stickyTop,
}: {
  categories: CatalogCategory[];
  storeOpen: boolean;
  /** Seção "Mais pedidos": só na página /cardapio (a home já tem o hero). */
  showFeatured?: boolean;
  /** Menu abaixo do hero (home): nenhuma foto do cardápio é o LCP, então nenhuma ganha prioridade alta. */
  belowFold?: boolean;
  /** Vitrine das lojas white-label: sem cabeçalho fixo acima, busca sempre visível e categorias na cor da marca. */
  compactHero?: boolean;
  /** Distância do topo em que as barras fixas (busca/categorias) ancoram. Padrão 0; o app do garçom passa a altura do cabeçalho dele. */
  stickyTop?: string;
}) {
  const { lines } = useCart();
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 2500));
    idle(() => void loadProductModal());
  }, []);
  const [selected, setSelected] = useState<CatalogProduct | null>(null);
  const [active, setActive] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeCat, setActiveCat] = useState<string | null>(null);
  const pillRefs = useRef(new Map<string, HTMLElement>());
  const spyLockUntil = useRef(0);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const upsells = useMemo(() => pickUpsells(categories), [categories]);
  const bestSellers = useMemo(() => pickBestSellers(categories), [categories]);
  const featured = useMemo(() => pickFeatured(categories), [categories]);
  const categoryNameByProduct = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) for (const p of c.products) map.set(p.id, c.name);
    return map;
  }, [categories]);

  /* Destinos e carimbos são do tema PASSPORT_TRAVEL: loja comum com um "X-México" no cardápio não vira viagem. */
  const { passport } = useStoreIdentity();

  /* Destino de cada produto + destinos que realmente têm itens no cardápio. */
  const { destinationsByProduct, available } = useMemo(() => {
    const byProduct = new Map<string, Destination[]>();
    const ids = new Set<string>();

    for (const category of passport ? categories : []) {
      for (const product of category.products) {
        const found = matchDestinations(category.name, product.name, product.description);
        if (found.length === 0) continue;
        byProduct.set(product.id, found);
        for (const d of found) ids.add(d.id);
      }
    }

    return {
      destinationsByProduct: byProduct,
      available: DESTINATIONS.filter((d) => ids.has(d.id)),
    };
  }, [categories, passport]);

  /* Destinos "carimbados": os que já têm algum item no carrinho. */
  const visited = useMemo(() => {
    const ids = new Set<string>();
    for (const line of lines) {
      for (const d of destinationsByProduct.get(line.productId) ?? []) ids.add(d.id);
    }
    return ids;
  }, [lines, destinationsByProduct]);

  /* Os cartões do hero disparam este evento. */
  useEffect(() => {
    function onSelectDestination(event: Event) {
      const id = (event as CustomEvent<string>).detail;
      setActive(available.some((d) => d.id === id) ? id : "all");
      setQuery("");
      setSearchOpen(false);
    }
    window.addEventListener(PASSPORT_SELECT_EVENT, onSelectDestination);
    return () =>
      window.removeEventListener(PASSPORT_SELECT_EVENT, onSelectDestination);
  }, [available]);

  /* Deep-link vindo da área do cliente: /?destino=<id>#cardapio filtra pelo destino e rola até o cardápio. */
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("destino");
    if (!id || !available.some((d) => d.id === id)) return;
    setActive(id);
    const timer = window.setTimeout(() => scrollToElement(document.getElementById("cardapio")), 120);
    return () => window.clearTimeout(timer);
  }, [available]);

  /* Categorias reais do cardápio, filtradas pelo destino ativo e pela busca (nome ou ingredientes). */
  const visible = useMemo(() => {
    const needle = normalizeSearch(query);
    return categories
      .map((category) => ({
        ...category,
        products: category.products.filter(
          (p) =>
            (active === "all" || destinationsByProduct.get(p.id)?.some((d) => d.id === active)) &&
            (!needle || normalizeSearch(`${p.name} ${p.description ?? ""}`).includes(needle)),
        ),
      }))
      .filter((category) => category.products.length > 0);
  }, [categories, active, destinationsByProduct, query]);

  /* Os dois primeiros itens do cardápio carregam já; o resto fica lazy. */
  const [firstProductId, secondProductId] = visible
    .flatMap((c) => c.products)
    .slice(0, 2)
    .map((p) => p.id);

  const visibleKey = visible.map((c) => c.id).join("|");
  const currentCat =
    activeCat && visible.some((c) => c.id === activeCat) ? activeCat : (visible[0]?.id ?? null);

  /* Scroll-spy: a seção que cruza a faixa logo abaixo da barra sticky vira a categoria ativa. */
  useEffect(() => {
    const ids = visibleKey ? visibleKey.split("|") : [];
    if (ids.length === 0 || typeof IntersectionObserver === "undefined") return;

    const topOffset = compactHero ? 120 : window.matchMedia("(min-width: 768px)").matches ? 270 : 72;
    const inView = new Set<string>();

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = entry.target.getAttribute("data-cat");
          if (!id) continue;
          if (entry.isIntersecting) inView.add(id);
          else inView.delete(id);
        }
        if (Date.now() < spyLockUntil.current) return;
        const first = ids.find((id) => inView.has(id));
        if (first) setActiveCat(first);
      },
      { rootMargin: `-${topOffset}px 0px -60% 0px`, threshold: 0 },
    );

    for (const id of ids) {
      const el = document.getElementById(`cat-${id}`);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [visibleKey, compactHero]);

  /* Mantém a pílula ativa centralizada na barra horizontal. */
  useEffect(() => {
    if (!currentCat) return;
    /* Rola só a lista horizontal; scrollIntoView também rolaria a página (pulo ao recarregar). */
    const pill = pillRefs.current.get(currentCat);
    const list = pill?.closest("ul");
    if (!pill || !list) return;
    centerInContainer(list, pill);
  }, [currentCat]);

  const goToCategory = useCallback((id: string) => {
    setActiveCat(id);
    spyLockUntil.current = Date.now() + 900;
    scrollToElement(document.getElementById(`cat-${id}`));
  }, []);

  /* Widget de busca rápida do hero: filtra e leva ao cardápio; atalhos de categoria rolam até a seção. */
  useEffect(() => {
    /* Rolagens agendadas: canceladas ao desmontar (senão disparam sem a página). */
    const timers: number[] = [];
    const later = (run: () => void) => timers.push(window.setTimeout(run, 60));
    function onSearch(event: Event) {
      setActive("all");
      setQuery((event as CustomEvent<string>).detail ?? "");
      setSearchOpen(true);
      later(() => scrollToElement(document.getElementById("cardapio")));
    }
    function onCategory(event: Event) {
      setActive("all");
      setQuery("");
      const id = (event as CustomEvent<string>).detail;
      later(() => goToCategory(id));
    }
    window.addEventListener(MENU_SEARCH_EVENT, onSearch);
    window.addEventListener(MENU_CATEGORY_EVENT, onCategory);
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      window.removeEventListener(MENU_SEARCH_EVENT, onSearch);
      window.removeEventListener(MENU_CATEGORY_EVENT, onCategory);
    };
  }, [goToCategory]);

  function openSearch() {
    setSearchOpen(true);
    requestAnimationFrame(() => {
      searchInputRef.current?.focus({ preventScroll: true });
      /* No mobile, leva o início dos resultados ao topo para o teclado não cobrir os primeiros cards. */
      if (!window.matchMedia("(max-width: 767px)").matches) return;
      const first = visible[0] ? document.getElementById(`cat-${visible[0].id}`) : null;
      scrollToElement(first ?? document.getElementById("cardapio"));
    });
  }

  function closeSearch() {
    setSearchOpen(false);
    setQuery("");
  }

  if (categories.every((c) => c.products.length === 0)) {
    return (
      <section
        id="cardapio"
        className="bg-[#F4F6F9] px-4 py-16 text-center text-sm text-[#475569]"
      >
        O cardápio está sendo atualizado. Volte em instantes.
      </section>
    );
  }

  const pillList = (
      <ul className="no-scrollbar flex min-w-0 flex-1 gap-2 overflow-x-auto after:block after:w-2 after:shrink-0 after:content-['']">
        {visible.map((category) => {
          const isCurrent = category.id === currentCat;
          return (
            <li key={category.id} className="shrink-0">
              <button
                type="button"
                ref={(el) => {
                  if (el) pillRefs.current.set(category.id, el);
                  else pillRefs.current.delete(category.id);
                }}
                onClick={() => goToCategory(category.id)}
                aria-current={isCurrent ? "true" : undefined}
                className={cn(
                  "block whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm transition duration-150 ease-out active:scale-95",
                  isCurrent
                    ? compactHero
                                ? "border-[rgb(var(--brand-rgb))] bg-[rgb(var(--brand-rgb))] font-semibold text-[rgb(var(--brand-fg))]"
                                : "border-amber-500 bg-amber-50 font-semibold text-amber-950"
                    : "border-slate-300 bg-white font-semibold text-[#0A2540] hover:border-[#F59E0B] hover:bg-[#F59E0B]/10",
                )}
              >
                {category.name}
              </button>
            </li>
          );
        })}
      </ul>
  );

  const activeDestination = available.find((d) => d.id === active) ?? null;
  const passportComplete =
    available.length > 1 && visited.size === available.length;

  function choose(id: string, el?: HTMLElement) {
    setActive(id);
    const list = el?.closest("nav");
    if (el && list) centerInContainer(list, el);
    scrollToElement(document.getElementById("rota"));
  }

  return (
    <section id="cardapio" className="scroll-mt-20 bg-[#F4F6F9] text-[#0A2540]">
      <FunnelVisit />
      {/* Carimbos + categorias: fixos juntos ao topo ao rolar (abaixo do header) */}
      {/* Mobile: só a barra de categorias é sticky (wrapper vira `contents`); md+: ambos juntos */}
      {compactHero ? (
        <div style={stickyTop ? { top: stickyTop } : undefined} className="sticky top-0 z-30 border-b border-slate-200 bg-[#F4F6F9]/90 backdrop-blur-md">
          <div className="mx-auto max-w-5xl space-y-2 px-4 py-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                ref={searchInputRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Escape" && setQuery("")}
                placeholder="Buscar produto no cardápio..."
                aria-label="Buscar no cardápio"
                className="h-10 w-full rounded-full border border-slate-300 bg-white pl-10 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[rgb(var(--brand-rgb))] focus:outline-none focus:ring-2 focus:ring-[rgb(var(--brand-rgb)/0.3)] [&::-webkit-search-cancel-button]:hidden"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Limpar busca"
                  className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              ) : null}
            </div>
            {pillList}
          </div>
        </div>
      ) : (
      <div className="contents md:sticky md:top-20 md:z-30 md:block md:bg-[#F4F6F9]/95 md:backdrop-blur-md">
        {available.length > 0 ? (
          <div className="border-b border-slate-200/80">
            <div className="relative mx-auto max-w-5xl">
              <nav
                aria-label="Filtrar por destino"
                className="no-scrollbar w-full overflow-x-auto"
              >
                <ul className="flex w-max min-w-full items-end gap-2.5 px-4 py-3">
                  <li>
                    <button
                      type="button"
                      onClick={(e) => choose("all", e.currentTarget)}
                      aria-pressed={active === "all"}
                      className={cn(
                        "flex h-[78px] min-w-[74px] flex-col items-center justify-center gap-1 rounded-xl border-2 text-[11px] font-bold transition duration-150 ease-out active:scale-95",
                        active === "all"
                          ? "border-dashed border-[#0A2540] bg-[#F59E0B] text-[#0A2540]"
                          : "border-transparent bg-[#0A2540] text-white hover:bg-[#0A2540]/90",
                      )}
                    >
                      <Globe2 className="h-6 w-6" strokeWidth={1.75} />
                      Todos
                    </button>
                  </li>

                  {available.map((destination) => {
                    const isActive = active === destination.id;
                    const isVisited = visited.has(destination.id);

                    return (
                      <li key={destination.id} className="relative">
                        <button
                          type="button"
                          onClick={(e) => choose(destination.id, e.currentTarget)}
                          aria-pressed={isActive}
                          aria-label={`${destination.city}${isVisited ? " (carimbado)" : ""}`}
                          className={cn(
                            "flex h-[78px] min-w-[74px] flex-col items-center justify-center rounded-xl border-2 px-1 transition duration-150 ease-out hover:-translate-y-0.5 active:scale-95",
                            isActive
                              ? "border-dashed border-[#0A2540] bg-[#F59E0B]"
                              : "border-transparent bg-[#0A2540] hover:bg-[#0A2540]/90",
                          )}
                        >
                          <PassportStamp
                            key={isVisited ? "visited" : "pending"}
                            stamp={destination.stamp}
                            destinationId={destination.id}
                            size={40}
                            distressed={false}
                            tone={isActive ? "blue" : isVisited ? "yellow" : "white"}
                            className={cn(
                              !isActive && isVisited && "animate-stamp-in",
                              !isActive && !isVisited && "opacity-60",
                            )}
                          />
                          <span
                            className={cn(
                              "mt-1 max-w-full truncate text-[10px] font-bold",
                              isActive ? "text-[#0A2540]" : "text-white",
                            )}
                          >
                            {destination.cardTitle}
                          </span>
                        </button>
                        {isVisited ? (
                          <BadgeCheck className="absolute -right-1.5 -top-1.5 h-5 w-5 rounded-full bg-[#F4F6F9] text-emerald-600" />
                        ) : null}
                      </li>
                    );
                  })}

                </ul>
              </nav>

            </div>
          </div>
        ) : null}

        {/* Categorias */}
        <div style={stickyTop ? { top: stickyTop } : undefined} className="sticky top-0 z-30 h-14 border-b border-slate-200 bg-[#F4F6F9]/95 backdrop-blur-md md:static md:z-auto md:h-auto md:border-slate-200/80 md:bg-transparent md:backdrop-blur-none">
          <div className="mx-auto flex h-full max-w-5xl items-center gap-2 px-4 md:h-auto md:py-2.5">
            {searchOpen ? (
              <>
                <div className="relative min-w-0 flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    ref={searchInputRef}
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => e.key === "Escape" && closeSearch()}
                    placeholder="Buscar lanche ou ingrediente..."
                    aria-label="Buscar no cardápio"
                    className="h-9 w-full rounded-full border border-slate-300 bg-white pl-9 pr-3 text-sm text-[#0A2540] placeholder:text-slate-400 focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]/30"
                  />
                </div>
                <button
                  type="button"
                  onClick={closeSearch}
                  aria-label="Fechar busca"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-white text-[#0A2540] transition active:scale-95"
                >
                  <X className="h-4 w-4" />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={openSearch}
                  aria-label="Buscar no cardápio"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-white text-[#0A2540] transition hover:border-[#F59E0B] active:scale-95"
                >
                  <Search className="h-4 w-4" />
                </button>
                {pillList}
              </>
            )}
          </div>
        </div>
      </div>
      )}

      {/* Mais pedidos (só em /cardapio): abaixo das barras de destinos e categorias, acima da lista.
          Some ao buscar ou filtrar por destino. */}
      {showFeatured && active === "all" && !query.trim() ? (
        <FeaturedCarousel
          products={featured}
          onSelect={(p) => {
            funnelEvent("VIEW_PRODUCT", p.id);
            setSelected(p);
          }}
        />
      ) : null}

      <div
        id="rota"
        className={cn("mx-auto max-w-5xl space-y-5 px-4 py-5 pb-40 md:pb-12", compactHero ? "scroll-mt-28" : "scroll-mt-16 md:scroll-mt-64")}
      >
        {passportComplete ? (
          <p className="animate-in fade-in zoom-in-95 rounded-2xl border-2 border-dashed border-[#F59E0B] bg-[#F59E0B]/10 p-4 text-center text-sm font-bold text-[#0A2540]">
            Passaporte completo! Você carimbou todos os destinos do cardápio.
            Bon voyage!
          </p>
        ) : null}

        {/* Cabeçalho do destino filtrado */}
        {activeDestination ? (
          <div className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-3 md:gap-y-2 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
            <PassportStamp
              key={activeDestination.id}
              stamp={activeDestination.stamp}
              destinationId={activeDestination.id}
              size={92}
              tone="blue"
              className="shrink-0 animate-stamp-in md:row-span-2"
            />
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-[0.25em] text-[#B45309]">
                Destino • {activeDestination.country}
              </p>
              <h2 className="font-display text-2xl font-bold uppercase leading-tight text-[#0A2540]">
                {activeDestination.city}
              </h2>
              <p className="mt-1 text-sm text-[#475569]">
                {activeDestination.tagline}
              </p>
            </div>
            <ul className="col-span-2 flex flex-wrap gap-1.5 md:col-span-1 md:col-start-2">
              {activeDestination.ingredients.map((ingredient) => (
                <li
                  key={ingredient}
                  className="rounded-full border border-[#F59E0B]/50 bg-[#F59E0B]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#92400E]"
                >
                  {ingredient}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {visible.map((category) => (
          <div
            key={category.id}
            id={`cat-${category.id}`}
            data-cat={category.id}
            className={cn("space-y-3 [contain-intrinsic-size:auto_640px] [content-visibility:auto]", compactHero ? "scroll-mt-28" : "scroll-mt-16 md:scroll-mt-64")}
          >
            <h2 className="font-display text-xl font-bold uppercase tracking-wide text-[#0A2540]">
              {category.name}
            </h2>
            {comboSections(category).map(({ title, products }) => (
              <div key={title ?? "all"} className="space-y-3">
                {title ? (
                  <h3 className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-[0.2em] text-[#0a2540b3] after:h-px after:flex-1 after:bg-[#0a2540b3]/40">
                    {title}
                  </h3>
                ) : null}
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 md:gap-3">
                  {products.map((product) => (
                    <ProductCard
                      key={product.id}
                      priority={!belowFold && (product.id === firstProductId || product.id === secondProductId)}
                      product={product}
                      destination={destinationsByProduct.get(product.id)?.[0] ?? null}
                      extraDestinations={destinationsByProduct.get(product.id)?.slice(1) ?? []}
                      bestSeller={bestSellers.has(product.id)}
                      onSelect={(p) => {
                        funnelEvent("VIEW_PRODUCT", p.id);
                        setSelected(p);
                      }}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ))}

        {visible.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-sm text-[#475569]">
            {query.trim()
              ? `Nenhum item encontrado para “${query.trim()}”.`
              : "Nenhum lanche deste destino está disponível agora."}
          </p>
        ) : null}
      </div>

      {selected ? (
        <ProductModal
          key={selected.id}
          product={selected}
          storeOpen={storeOpen}
          categoryName={categoryNameByProduct.get(selected.id)}
          upsells={upsells}
          onClose={() => setSelected(null)}
        />
      ) : null}
    </section>
  );
}
