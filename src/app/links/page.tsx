import {
  Link2,
  MapPin,
  MessageCircle,
  Instagram,
  Phone,
  Star,
  UtensilsCrossed,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { getStorefrontData } from "@/actions/storefront";
import { readableOn, safePrimaryColor } from "@/core/customer/portal";
import { summarizeOpeningHours } from "@/core/store/hours-summary";
import { isInternalLink, resolveStoreLinks, storeLinksPage, type LinkIcon } from "@/core/store/links-page";
import { showcasePalette } from "@/core/storefront/hero";
import { PASSPORT_LINKS_STYLE } from "@/core/themes/passport-travel/identity";
import { buildStorePageMetadata } from "@/core/seo/tenant-seo";
import { getRequestBrand, type RequestBrand } from "@/infra/brand/get-brand";
import { publicPageViewport } from "@/infra/seo/page-metadata";
import { getRequestSite } from "@/infra/seo/request-seo";
import { storePhrases } from "@/core/store/store-article";

/* Depende do endereço (loja) de cada visita: nunca pode ser servida do cache de outra loja. */
export const dynamic = "force-dynamic";

/** A página desta loja: o que o dono salvou ou, sem nada salvo, o ponto de partida dela (o mesmo que o editor mostra). */
function pageOf(found: RequestBrand, phone: string | null | undefined) {
  const { brand } = found;
  return storeLinksPage(found.linksPage, { flagship: brand.flagship, phone, address: brand.address, instagramUrl: brand.instagramUrl });
}

export async function generateMetadata(): Promise<Metadata> {
  const site = await getRequestSite();
  if (site.kind !== "STORE") return { title: "Links", robots: { index: false, follow: false } };
  const { found, seo, canonical } = site.store;
  const page = pageOf(found, found.phoneWhatsapp);
  const slogan = page.tagline ?? found.brand.slogan ?? "";
  return buildStorePageMetadata(seo, canonical, {
    path: "/links",
    title: "Links",
    shareTitle: page.title ?? found.brand.name,
    description: `${slogan ? `${slogan} ` : ""}Peça pelo site, fale no WhatsApp e acompanhe seu pedido ${storePhrases(found.brand.name).at}.`,
  });
}

export async function generateViewport(): Promise<Viewport> {
  return publicPageViewport();
}

const ICONS: Record<LinkIcon, LucideIcon> = {
  menu: UtensilsCrossed,
  whatsapp: MessageCircle,
  group: Users,
  map: MapPin,
  instagram: Instagram,
  phone: Phone,
  star: Star,
  link: Link2,
};

const base =
  "group grid w-full grid-cols-[1.5rem_1fr_1.5rem] items-center gap-3 rounded-xl border px-4 py-4 text-center font-semibold transition duration-200 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]";

export default async function LinksPage() {
  const [data, found] = await Promise.all([getStorefrontData().catch(() => null), getRequestBrand()]);
  /* Raiz da plataforma, painel e endereço sem loja não têm página de links. */
  if (!found) notFound();
  const { brand, logoUrl } = found;
  /* Um motor só para todas as lojas: muda apenas a paleta (a cor da loja; a de marca própria tem a dela no tema). */
  const accent = brand.flagship ? PASSPORT_LINKS_STYLE.accent : safePrimaryColor(found.primaryColor);
  const background = brand.flagship ? PASSPORT_LINKS_STYLE.background : showcasePalette(accent).base;
  const physical = data?.tenant.hasPhysicalAddress !== false;
  const phone = data?.tenant.phoneWhatsapp ?? found.phoneWhatsapp;
  const hoursLines = data ? summarizeOpeningHours(data.tenant.openingHours) : [];

  const page = pageOf(found, phone);
  const links = resolveStoreLinks(page.links, { phone, mapsQuery: brand.mapsQuery, hasPhysicalAddress: physical });
  const avatarSrc = page.avatarUrl ?? logoUrl;
  const title = page.title ?? brand.name;
  const tagline = page.tagline ?? brand.slogan;
  const locationText = physical ? (page.locationLine ?? brand.address) : null;

  return (
    <main className="relative min-h-dvh overflow-hidden text-slate-100" style={{ backgroundColor: background, ["--primary" as string]: accent } as React.CSSProperties}>
      {/* Brilho suave na cor da loja atrás da logo e do cabeçalho. */}
      <div
        aria-hidden
        data-testid="links-glow"
        className="pointer-events-none absolute inset-0"
        style={{ backgroundImage: "radial-gradient(circle at 50% 16%, color-mix(in srgb, var(--primary) 22%, transparent), transparent 62%)" }}
      />
      <div className="relative mx-auto flex min-h-dvh w-full max-w-sm flex-col items-center justify-center px-4 py-10 text-center sm:max-w-md sm:py-12">
        <div className="flex w-full flex-col items-center gap-8 sm:gap-10">
          <header className="flex w-full flex-col items-center space-y-3 text-center">
            {avatarSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatarSrc}
                alt={`Logo ${storePhrases(brand.name).of}`}
                data-testid="links-logo"
                className="mx-auto block h-auto w-40 object-contain drop-shadow-[0_6px_24px_rgba(0,0,0,0.45)] sm:w-48"
              />
            ) : null}
            <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">{title}</h1>
            {tagline ? (
              <p className="text-sm font-medium" style={{ color: accent }}>
                {tagline}
              </p>
            ) : null}
            <div className="flex flex-col items-center space-y-1">
              {locationText ? (
                <p className="flex items-center justify-center gap-1.5 text-xs text-slate-400">
                  <MapPin className="h-3.5 w-3.5" aria-hidden /> {locationText}
                </p>
              ) : null}
              {page.infoLine ? (
                <p data-testid="links-info" className="flex items-center justify-center gap-2 text-xs font-light text-slate-400 sm:text-sm">
                  {page.infoLine}
                </p>
              ) : null}
              {hoursLines.map((line) => (
                <p key={line} className="flex items-center justify-center gap-2 text-xs font-light text-slate-400 sm:text-sm">
                  {line}
                </p>
              ))}
            </div>
          </header>

          <nav aria-label={`Links ${storePhrases(brand.name).of}`} className="flex w-full flex-col items-center gap-3">
            {links.map(({ id, label, hint, url, icon, highlight }) => {
              const Icon = ICONS[icon];
              const content = (
                <>
                  <Icon className="h-6 w-6 shrink-0" style={{ color: highlight ? "currentColor" : accent }} aria-hidden />
                  <span className="flex min-w-0 flex-col items-center leading-tight">
                    <span>{label}</span>
                    {hint ? <span className={`text-xs font-normal ${highlight ? "opacity-75" : "text-slate-400"}`}>{hint}</span> : null}
                  </span>
                  <span aria-hidden />
                </>
              );
              const cls = highlight
                ? `${base} shadow-lg hover:brightness-110`
                : `${base} border-white/10 bg-white/[0.04] text-slate-100 backdrop-blur-sm hover:border-[color-mix(in_srgb,var(--primary)_50%,transparent)] hover:bg-white/10`;
              const style = highlight ? { backgroundColor: accent, borderColor: accent, color: brand.flagship ? PASSPORT_LINKS_STYLE.background : readableOn(accent) } : undefined;
              return isInternalLink(url) ? (
                <Link key={id} href={url} className={cls} style={style}>
                  {content}
                </Link>
              ) : (
                <a key={id} href={url} target="_blank" rel="noopener noreferrer" className={cls} style={style}>
                  {content}
                </a>
              );
            })}
          </nav>

          <footer className="text-center text-xs text-slate-500">
            {brand.name} © {new Date().getFullYear()} • Todos os direitos reservados
          </footer>
        </div>
      </div>
    </main>
  );
}
