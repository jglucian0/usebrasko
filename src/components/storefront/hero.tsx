import {
  BadgeCheck,
  Bike,
  CheckCircle,
  Coffee,
  Plane,
  ShoppingBag,
} from "lucide-react";

import type { CSSProperties } from "react";

import type { PublicTenant } from "@/actions/storefront";
import type {
  CatalogProduct,
  CatalogCategory,
  CatalogDeliveryZone,
} from "@/core/schemas/product";
import type { StoreStatus } from "@/core/store/opening-hours";

import { parseHeadline } from "@/core/storefront/headline";
import { lightSurface } from "@/lib/color-utils";
import { cn, normalizeSearch } from "@/lib/utils";

import { PlaneTrail } from "./brand-marks";
import { DESTINATIONS, matchDestination } from "./destinations";
import { DigitalBoardingPass } from "./digital-boarding-pass";
import { pickQuickOrderItem, quickOrderCandidates } from "./menu-bridge";
import { HeroCartSpacer } from "./hero-cart-spacer";
import { HeroSyncProvider } from "./hero-sync";
import { PassportCarousel, type CarouselCard } from "./passport-carousel";
import { heroContentFor } from "./heroes/registry";
import type { HeroContent } from "./heroes/types";

/** Cartões definidos à mão para a loja: cada um liga-se ao primeiro produto disponível cujo nome ou categoria contém o trecho. */
function buildCustomCards(
  content: HeroContent,
  categories: CatalogCategory[],
): CarouselCard[] {
  return (content.cards ?? []).map((card) => {
    const needle = card.productMatch ? normalizeSearch(card.productMatch) : "";
    let product: CatalogProduct | null = null;
    let categoryId: string | null = null;
    if (needle) {
      for (const category of categories) {
        product =
          category.products.find(
            (p) =>
              p.isAvailable &&
              normalizeSearch(`${p.name} ${category.name}`).includes(needle),
          ) ?? null;
        if (product) {
          categoryId = category.id;
          break;
        }
      }
    }
    /* Sem produto casado: a categoria de mesmo nome do cartão (ex.: CAFÉS = Cafés). */
    if (!categoryId) {
      const title = normalizeSearch(card.destination.cardTitle);
      categoryId = categories.find((c) => c.products.length > 0 && normalizeSearch(c.name) === title)?.id ?? null;
    }
    return {
      destination: card.destination,
      imageUrl: product?.imageUrl ?? null,
      dish: product?.name ?? card.destination.city,
      product,
      artworkUrl: card.artworkUrl,
      categoryId,
      brand: content.cardBrand,
    };
  });
}

/** Um cartão por destino, preferindo o produto que já tem foto cadastrada. */
function buildCards(categories: CatalogCategory[]): CarouselCard[] {
  const picked = new Map<string, CarouselCard>();

  for (const category of categories) {
    for (const product of category.products) {
      if (!product.isAvailable) continue;
      const destination = matchDestination(category.name, product.name);
      if (!destination) continue;

      const current = picked.get(destination.id);
      if (!current || (!current.imageUrl && product.imageUrl)) {
        picked.set(destination.id, {
          destination,
          imageUrl: product.imageUrl,
          dish: product.name,
          product,
        });
      }
    }
  }

  // Sem cardápio temático ainda: mostra os destinos como vitrine de placeholders.
  if (picked.size === 0) {
    return DESTINATIONS.slice(0, 3).map((destination) => ({
      destination,
      imageUrl: null,
      dish: destination.city,
      product: null,
    }));
  }

  return DESTINATIONS.flatMap((d) => picked.get(d.id) ?? []);
}

/** Ícones dos 3 diferenciais, por posição (os textos vêm do conteúdo da loja). */
const FEATURE_ICONS = [Plane, ShoppingBag, BadgeCheck] as const;
const FEATURE_ICON_BY_NAME = {
  plane: Plane,
  coffee: Coffee,
  "shopping-bag": ShoppingBag,
  "badge-check": BadgeCheck,
  "check-circle": CheckCircle,
  bike: Bike,
} as const;

export function Hero({
  tenant,
  store,
  zones,
  categories,
}: {
  tenant: PublicTenant;
  store: StoreStatus;
  zones: CatalogDeliveryZone[];
  categories: CatalogCategory[];
}) {
  const content = heroContentFor(tenant.slug, { name: tenant.name, niche: tenant.niche, categories, flagship: tenant.brand?.flagship });
  const cards = content.cards
    ? buildCustomCards(content, categories)
    : buildCards(categories).map((card) => ({ ...card, brand: content.cardBrand }));
  const pickupAvailable = tenant.hasPhysicalAddress !== false;
  const headline = parseHeadline(content.headline);
  /* Fundo claro cadastrado pela loja: textos escuros e cartões claros. A loja de marca própria nunca muda. */
  const surface = tenant.brand?.flagship ? null : lightSurface(tenant.surfaceColor, tenant.primaryColor);
  const light = surface !== null;
  const features = content.features
    .map((feature, i) => ({ ...feature, icon: feature.icon ? FEATURE_ICON_BY_NAME[feature.icon] : FEATURE_ICONS[i] }))
    /* Loja sem balcão não promete retirada (o segundo diferencial de todo hero é o de retirada). */
    .filter((_, i) => pickupAvailable || i !== 1);

  return (
    <section
      data-surface={light ? "light" : undefined}
      style={surface?.vars as CSSProperties | undefined}
      className={cn(
        "relative isolate flex min-h-[calc(100svh-5rem)] flex-col max-md:min-h-0 overflow-hidden",
        light ? "bg-[color:var(--surface-bg)]" : "bg-[#071329]",
      )}
    >
      {/* ----------------------------- Fundo ----------------------------- */}
      {/* <img> com srcset (e não CSS background): o preload scanner já descobre no HTML e o celular baixa ~18 KB em vez de 174 KB. */}
      {content.background ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          aria-hidden="true"
          alt=""
          src={content.background.src}
          srcSet={content.background.srcSet}
          sizes="100vw"
          width={content.background.width}
          height={content.background.height}
          fetchPriority="high"
          decoding="async"
          draggable={false}
          className="pointer-events-none absolute inset-0 -z-10 h-full w-full object-cover object-center"
        />
      ) : light ? null : (
        /* Sem foto (hero padrão de loja nova): brilho suave do destaque da loja sobre o fundo escuro do tema. */
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_70%_35%,rgba(var(--brand-rgb),0.22),transparent_60%)]"
        />
      )}
      {surface ? (
        /* Fundo claro: véu translúcido (a foto aparece de leve, sem escurecer a tela). */
        content.background ? (
          <div aria-hidden="true" data-testid="hero-veil" className="pointer-events-none absolute inset-0 -z-10 backdrop-blur-[2px]" style={{ backgroundColor: surface.veil }} />
        ) : null
      ) : (
        <>
          {/* Escurece levemente e suaviza as bordas para manter o texto legível */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_50%_45%,rgba(1,10,40,0.15)_30%,rgba(1,10,40,0.6)_100%)]"
          />
          {/* Desktop: gradiente direcional sutil só atrás da coluna de texto (mapa intacto no resto) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 -z-10 hidden w-1/2 bg-gradient-to-r from-[#071329]/75 via-[#071329]/25 to-transparent md:block"
          />
        </>
      )}

      {/* --------------------------- Conteúdo --------------------------- */}
      <HeroSyncProvider>
        <div className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 content-center items-center gap-10 px-4 py-10 max-md:flex max-md:min-h-[calc(100svh-116px)] max-md:flex-col max-md:justify-evenly max-md:gap-2 max-md:px-4 max-md:py-2.5 max-md:pb-16 md:px-8 md:portrait:justify-items-center md:portrait:gap-6 lg:landscape:grid-cols-12 lg:gap-8 lg:px-10 xl:gap-10 xl:px-8 [@media(min-height:800px)]:max-md:gap-4">
          {/* Copy + cartão de embarque (no mobile os filhos são reordenados) */}
          <div className="max-md:contents md:portrait:contents lg:col-span-6">
            <div className="relative min-w-0 max-md:order-1 max-md:pt-5 md:portrait:order-1">
              {/* Mobile: gradiente radial suave só atrás do bloco de texto (fundo escuro) */}
              {light ? null : (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-x-6 -inset-y-4 -z-10 bg-[radial-gradient(ellipse_at_center,rgba(7,19,41,0.7)_0%,rgba(7,19,41,0.35)_45%,transparent_75%)] md:hidden"
                />
              )}
              <h1
                className={cn(
                  "font-poppins text-5xl font-extrabold uppercase leading-[1.08] tracking-tight max-md:text-center max-md:text-2xl max-md:leading-[1.1] sm:text-6xl max-md:sm:text-[28px] md:portrait:text-center lg:landscape:text-[44px] xl:landscape:text-6xl",
                  light ? "text-[color:var(--surface-ink)]" : "text-white",
                )}
              >
                {headline.map((line, i) => (
                  <span key={i} className="block">
                    {line.map((segment, j) =>
                      segment.highlight ? (
                        <span key={j} className={light ? "text-[color:var(--surface-accent)]" : "text-[#F59E0B]"}>
                          {segment.text}
                        </span>
                      ) : (
                        segment.text
                      ),
                    )}
                  </span>
                ))}
              </h1>

              <p
                className={cn(
                  "mt-5 max-w-lg text-base leading-relaxed md:portrait:mx-auto md:portrait:text-center max-md:mx-auto max-md:mt-1.5 max-md:max-w-xs max-md:text-center max-md:text-xs max-md:leading-snug",
                  light ? "text-[color:var(--surface-muted)]" : "text-[#CBD5E1] max-md:text-slate-300",
                )}
              >
                <span className="md:hidden">{content.subtitle.short}</span>
                <span className="hidden md:inline">
                  {content.subtitle.long}
                </span>
              </p>
            </div>

            <div className="mt-7 max-md:order-3 max-md:mt-0 max-md:w-full md:portrait:order-3 md:portrait:mt-0 md:portrait:w-full md:portrait:max-w-md">
              <DigitalBoardingPass
                quickOrder={
                  content.quickOrder
                    ? (() => {
                        const candidates = quickOrderCandidates(categories, content.quickOrderCategories ?? []);
                        return { item: candidates[0] ?? pickQuickOrderItem(categories), candidates };
                      })()
                    : undefined
                }
                cards={cards}
                storeOpen={store.isOpen}
                route={content.route}
                pickupAvailable={pickupAvailable}
                light={light}
              />
            </div>
          </div>

          {/* Carrossel de passaportes */}
          <div className="relative min-w-0 max-md:order-2 md:portrait:order-2 md:portrait:w-full lg:col-span-6">
            {content.planeTrails !== false ? (
              <>
                <PlaneTrail
                  width={140}
                  className="pointer-events-none absolute -left-9 -top-6 hidden text-gold lg:landscape:block"
                />
                <PlaneTrail
                  width={100}
                  className="pointer-events-none absolute -left-[155px] top-[500px] hidden text-gold/70 lg:landscape:block"
                />
                <PlaneTrail
                  width={84}
                  flip
                  className="pointer-events-none absolute right-6 top-0 hidden text-gold/80 lg:landscape:block"
                />
              </>
            ) : null}
            <PassportCarousel
              cards={cards}
              title={content.carouselTitle}
              subtitle={content.carouselSubtitle}
              compact={Boolean(content.quickOrder)}
              light={light}
            />
          </div>
        </div>
      </HeroSyncProvider>

      {/* ------------------------- Diferenciais ------------------------- */}
      <div className="mx-auto w-full max-w-7xl px-4 pb-8 max-md:pb-3 md:px-8 lg:px-10 xl:px-8">
        {/* Mobile: faixa horizontal compacta */}
        <ul className={cn("grid grid-cols-3 gap-2 border-t pt-3 text-center md:hidden", light ? "border-stone-200/70" : "border-white/10")}>
          {features.map(({ icon: Icon, title }) => (
            <li key={title} className="flex flex-col items-center gap-1">
              <Icon className={cn("h-4 w-4", light ? "text-[color:var(--surface-ink)]" : "text-[#F59E0B]")} strokeWidth={1.75} />
              <p className={cn("text-[11px] font-medium", light ? "text-[color:var(--surface-ink)]" : "text-slate-300")}>{title}</p>
            </li>
          ))}
        </ul>
        <ul
          className={cn(
            "mx-auto hidden w-auto flex-wrap items-center justify-center gap-5 gap-x-12 md:flex",
            light ? "w-full border-t border-stone-200/70 pt-5 text-[color:var(--surface-ink)]" : "text-white",
          )}
        >
          {features.map(({ icon: Icon, title, subtitle }) => (
            <li key={title} className="flex items-center gap-3">
              <Icon
                className={cn("h-9 w-9 shrink-0", light ? "text-[color:var(--surface-ink)]" : "text-[#F59E0B]")}
                strokeWidth={1.5}
              />
              <div className="leading-tight">
                <p className="text-sm font-semibold">{title}</p>
                <p className={cn("text-xs", light ? "text-stone-600" : "text-slate-400")}>{subtitle}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <HeroCartSpacer />
    </section>
  );
}
