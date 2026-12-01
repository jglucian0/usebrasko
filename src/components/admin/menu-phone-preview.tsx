"use client";

import { Globe2, ImageOff, Plus, Receipt, Search, Star, Stamp, UtensilsCrossed } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";

import { buildThemeCss, type StoreTheme } from "@/core/brand/store-theme";
import { comboSections } from "@/core/menu/combo-sections";
import { DEFAULT_LOYALTY, type LoyaltyProgram } from "@/core/loyalty/program";
import { getProductDisplayPrice } from "@/core/menu/pricing";
import { previewTabs } from "@/core/menu/preview";
import type { CatalogCategory, CatalogProduct } from "@/core/schemas/product";
import { DESTINATIONS, matchDestinations, type Destination } from "@/components/storefront/destinations";
import { featuredLayout, pickFeatured } from "@/components/storefront/featured";
import { PassportStamp } from "@/components/storefront/passport-stamp";
import { StoreLogo } from "@/components/storefront/store-logo";
import { pickBestSellers } from "@/components/storefront/upsell";
import { cn, formatCents } from "@/lib/utils";

import { useAdminStoreOpen } from "./admin-polling";
import { loyaltyIconComponent } from "./loyalty-icon";

export type PreviewStore = {
  name: string;
  logoUrl: string | null;
  /** Loja de marca própria (usa o logo do projeto no cabeçalho, como o site). */
  flagship: boolean;
  /** Programa de fidelidade da loja (define a aba da barra inferior). */
  loyalty?: LoyaltyProgram;
  /** Módulo de marketing ligado: sem ele a aba de fidelidade não aparece (o cliente não a vê no site). */
  marketing?: boolean;
  /** Tema do site da loja: o preview aplica o MESMO que o cliente vê (sem tema = visual padrão). */
  theme?: StoreTheme | null;
};

/** Largura do celular simulado (px de CSS) e fator de escala para caber na coluna do painel. */
const PHONE_WIDTH = 390;
const PHONE_HEIGHT = 780;
const SCALE = 0.82;

function PreviewProductCard({
  product,
  destinations,
  bestSeller,
  flagship,
}: {
  product: CatalogProduct;
  destinations: Destination[];
  bestSeller: boolean;
  flagship: boolean;
}) {
  const unavailable = !product.isAvailable;
  const price = getProductDisplayPrice(product);
  return (
    <div className="relative">
      <div
        className={cn(
          "flex w-full items-start justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3 text-left shadow-sm",
          unavailable && "opacity-60",
        )}
      >
        <div className="min-w-0 flex-1">
          {destinations.length > 0 || bestSeller ? (
            <div className="mb-1 flex flex-wrap items-center gap-1.5">
              {destinations.map((d) => (
                <span
                  key={d.id}
                  className="inline-block rounded-full bg-[#0A2540]/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#0A2540]/70"
                >
                  {d.city}
                </span>
              ))}
              {bestSeller ? (
                <span className="inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                  ★ Mais pedido
                </span>
              ) : null}
            </div>
          ) : null}
          <h3 className="text-[15px] font-bold leading-tight text-[#0A2540]">{product.name}</h3>
          {product.description ? (
            <p className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-[#475569]">{product.description}</p>
          ) : null}
          <div className="mt-1.5 flex items-center gap-2">
            <span className="text-base font-extrabold text-[#0A2540]">
              {price.from ? <span className="mr-1 text-[11px] font-semibold text-[#475569]">a partir de</span> : null}
              {formatCents(price.cents)}
            </span>
            {unavailable ? (
              <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700">Esgotado</span>
            ) : null}
          </div>
        </div>

        <div className="relative aspect-square h-[88px] w-[88px] shrink-0 overflow-hidden rounded-xl bg-[#E2E8F0]">
          {product.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={product.imageUrl} alt="" width={96} height={96} loading="lazy" decoding="async" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-[#94A3B8]">
              {flagship ? <Stamp className="h-8 w-8" strokeWidth={1.25} /> : <ImageOff className="h-7 w-7" strokeWidth={1.5} />}
            </div>
          )}
        </div>
      </div>
      {!unavailable ? (
        <span className="absolute right-[18px] top-[62px] flex h-8 w-8 items-center justify-center rounded-full bg-[#F59E0B] text-[#0A2540] shadow-md" aria-hidden>
          <Plus className="h-5 w-5" strokeWidth={2.5} />
        </span>
      ) : null}
    </div>
  );
}

function PreviewFeaturedCard({ product }: { product: CatalogProduct }) {
  const price = getProductDisplayPrice(product);
  return (
    <li className="w-[78vw] max-w-[290px] shrink-0">
      <div className="h-full overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        <div className="relative aspect-[4/3] overflow-hidden bg-[#E2E8F0]">
          {product.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={product.imageUrl} alt="" width={290} height={218} loading="lazy" decoding="async" className="h-full w-full object-cover" />
          ) : null}
          <span className="absolute left-2.5 top-2.5 rounded-full bg-white/90 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#0A2540] shadow-sm">
            Mais pedido
          </span>
        </div>
        <div className="space-y-0.5 px-3 pt-2.5">
          <h3 className="line-clamp-1 text-base font-semibold text-[#0A2540]">{product.name}</h3>
          {product.description ? <p className="line-clamp-1 text-xs text-[#475569]">{product.description}</p> : null}
        </div>
        <div className="flex items-center justify-between gap-2 px-3 pb-3 pt-2">
          <span className="text-base font-extrabold text-[#0A2540]">
            {price.from ? <span className="mr-1 text-[11px] font-semibold text-[#475569]">a partir de</span> : null}
            {formatCents(price.cents)}
          </span>
          <span className="flex h-8 items-center gap-1 rounded-full bg-[#F59E0B] px-3 text-xs font-bold text-[#0A2540] shadow-sm">
            <Plus className="h-4 w-4" strokeWidth={2.5} /> Adicionar
          </span>
        </div>
      </div>
    </li>
  );
}

/**
 * Prévia do cardápio do cliente no celular: reproduz o layout mobile do site (cabeçalho, carimbos de destino, barra de
 * categorias, "Mais pedidos", cartões de produto e barra inferior) com as classes do próprio site, sobre os dados já
 * carregados na tela. Estática: não abre carrinho nem registra visita. Mudou o visual do cardápio do cliente
 * (`storefront/menu.tsx`, `product-card.tsx`, `featured-carousel.tsx`)? Ajuste aqui também.
 */
export function MenuPhonePreview({
  store,
  categories,
  selectedCategoryId,
}: {
  store: PreviewStore;
  categories: CatalogCategory[];
  selectedCategoryId?: string | null;
}) {
  const isOpen = useAdminStoreOpen();
  const tabs = previewTabs({ marketing: store.marketing ?? false, loyaltyName: store.loyalty?.name });
  const scrollRef = useRef<HTMLDivElement>(null);

  const { destinationsByProduct, available } = useMemo(() => {
    const byProduct = new Map<string, Destination[]>();
    const ids = new Set<string>();
    for (const category of categories) {
      for (const product of category.products) {
        const found = matchDestinations(category.name, product.name, product.description);
        if (found.length === 0) continue;
        byProduct.set(product.id, found);
        for (const d of found) ids.add(d.id);
      }
    }
    return { destinationsByProduct: byProduct, available: DESTINATIONS.filter((d) => ids.has(d.id)) };
  }, [categories]);
  const bestSellers = useMemo(() => pickBestSellers(categories), [categories]);
  const featured = useMemo(() => pickFeatured(categories), [categories]);
  const showFeatured = featuredLayout(featured.length) !== "hidden";

  const currentCategoryId =
    selectedCategoryId && categories.some((c) => c.id === selectedCategoryId) ? selectedCategoryId : categories[0]?.id;

  /* A categoria escolhida na lista rola até o topo da prévia (só o quadro do celular rola, nunca a página). */
  useEffect(() => {
    const box = scrollRef.current;
    if (!box) return;
    if (!selectedCategoryId) {
      box.scrollTo({ top: 0 });
      return;
    }
    const section = box.querySelector<HTMLElement>(`[data-preview-cat="${selectedCategoryId}"]`);
    if (section) box.scrollTo({ top: Math.max(0, section.offsetTop - 56) });
  }, [selectedCategoryId]);

  return (
    <div
      data-testid="menu-phone-preview"
      className="mx-auto rounded-[2.5rem] border-[10px] border-[#121417] bg-[#121417] shadow-xl"
      style={{ width: PHONE_WIDTH * SCALE + 20 }}
    >
      <div className="overflow-hidden rounded-[1.8rem]" style={{ width: PHONE_WIDTH * SCALE, height: PHONE_HEIGHT * SCALE }}>
        {/* O conteúdo é desenhado em 390px de largura (um celular real) e reduzido para caber na coluna. */}
        <div
          data-preview-theme={store.theme ? "on" : undefined}
          className="relative bg-[#F4F6F9] text-[#0A2540]"
          style={{ width: PHONE_WIDTH, height: PHONE_HEIGHT, zoom: SCALE }}
        >
          {store.theme ? <style dangerouslySetInnerHTML={{ __html: buildThemeCss(store.theme, "[data-preview-theme]") }} /> : null}
          <div ref={scrollRef} className="no-scrollbar h-full overflow-y-auto pb-20">
            {/* Cabeçalho do site */}
            <header className="flex h-20 items-center justify-between gap-4 border-b border-white/10 bg-[#071329] px-4">
              <StoreLogo store={{ name: store.name, logoUrl: store.logoUrl, flagship: store.flagship }} className="h-12" />
              {isOpen === null ? null : (
                <span
                  className={cn(
                    "inline-block rounded-full px-2.5 py-1 text-xs font-semibold",
                    isOpen ? "bg-emerald-500/15 text-emerald-300" : "bg-red-500/15 text-red-300",
                  )}
                >
                  {isOpen ? "Aberto" : "Fechado"}
                </span>
              )}
            </header>

            {categories.length === 0 ? (
              <section className="px-4 py-16 text-center text-sm text-[#475569]">
                O cardápio está sendo atualizado. Volte em instantes.
              </section>
            ) : (
              <section>
                {/* Carimbos de destino */}
                {available.length > 0 ? (
                  <div className="border-b border-slate-200/80">
                    <ul className="no-scrollbar flex w-max min-w-full items-end gap-2.5 overflow-x-auto px-4 py-3">
                      <li>
                        <span className="flex h-[78px] min-w-[74px] flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-[#0A2540] bg-[#F59E0B] text-[11px] font-bold text-[#0A2540]">
                          <Globe2 className="h-6 w-6" strokeWidth={1.75} />
                          Todos
                        </span>
                      </li>
                      {available.map((destination) => (
                        <li key={destination.id}>
                          <span className="flex h-[78px] min-w-[74px] flex-col items-center justify-center rounded-xl border-2 border-transparent bg-[#0A2540] px-1">
                            <PassportStamp
                              stamp={destination.stamp}
                              destinationId={destination.id}
                              size={40}
                              distressed={false}
                              tone="white"
                              className="opacity-60"
                            />
                            <span className="mt-1 max-w-full truncate text-[10px] font-bold text-white">{destination.cardTitle}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {/* Categorias (fixas ao rolar, como no site) */}
                <div className="sticky top-0 z-10 h-14 border-b border-slate-200 bg-[#F4F6F9]/95 backdrop-blur-md">
                  <div className="flex h-full items-center gap-2 px-4">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-white text-[#0A2540]">
                      <Search className="h-4 w-4" />
                    </span>
                    <ul className="no-scrollbar flex min-w-0 flex-1 gap-2 overflow-x-auto after:block after:w-2 after:shrink-0 after:content-['']">
                      {categories.map((category) => (
                        <li key={category.id} className="shrink-0">
                          <span
                            className={cn(
                              "block whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm",
                              category.id === currentCategoryId
                                ? "border-amber-500 bg-amber-50 font-semibold text-amber-950"
                                : "border-slate-300 bg-white font-semibold text-[#0A2540]",
                            )}
                          >
                            {category.name}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Mais pedidos */}
                {showFeatured ? (
                  <section className="px-4 pb-3 pt-5">
                    <h2 className="flex items-center gap-2 font-display text-xl font-bold uppercase tracking-wide text-[#0A2540]">
                      <Star className="h-5 w-5 fill-[#F59E0B] text-[#F59E0B]" aria-hidden />
                      Mais pedidos
                    </h2>
                    <ul className="no-scrollbar -mx-4 mt-3 flex gap-4 overflow-x-auto px-4 pb-2">
                      {featured.map((product) => (
                        <PreviewFeaturedCard key={product.id} product={product} />
                      ))}
                    </ul>
                  </section>
                ) : null}

                {/* Lista */}
                <div className="space-y-5 px-4 py-5">
                  {categories.map((category) => (
                    <div key={category.id} data-preview-cat={category.id} className="space-y-3">
                      <h2 className="font-display text-xl font-bold uppercase tracking-wide text-[#0A2540]">{category.name}</h2>
                      {comboSections(category).map(({ title, products }) => (
                        <div key={title ?? "all"} className="space-y-3">
                          {title ? (
                            <h3 className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-[0.2em] text-[#0a2540b3] after:h-px after:flex-1 after:bg-[#0a2540b3]/40">
                              {title}
                            </h3>
                          ) : null}
                          <div className="grid grid-cols-1 gap-2.5">
                            {products.map((product) => (
                              <PreviewProductCard
                                key={product.id}
                                product={product}
                                destinations={destinationsByProduct.get(product.id) ?? []}
                                bestSeller={bestSellers.has(product.id)}
                                flagship={store.flagship}
                              />
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>

          {/* Barra inferior do site (celular) */}
          <nav
            aria-label="Navegação principal"
            style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
            className="absolute inset-x-0 bottom-0 z-20 grid h-14 items-center border-t border-slate-200/80 bg-white/95 shadow-[0_-4px_20px_rgba(0,0,0,0.06)]"
          >
            {tabs.map((tab) => {
              const Icon = tab.id === "menu" ? UtensilsCrossed : tab.id === "orders" ? Receipt : loyaltyIconComponent((store.loyalty ?? DEFAULT_LOYALTY).icon);
              const active = tab.id === "menu";
              return (
                <span
                  key={tab.id}
                  className={cn(
                    "relative flex h-full flex-col items-center justify-center gap-0.5 text-[11px]",
                    active ? "font-semibold text-amber-500" : "font-medium text-slate-500",
                  )}
                >
                  {active ? <span aria-hidden className="absolute inset-x-6 top-0 h-0.5 rounded-b bg-amber-500" /> : null}
                  <Icon size={20} strokeWidth={1.75} />
                  {tab.label}
                </span>
              );
            })}
          </nav>
        </div>
      </div>
    </div>
  );
}
