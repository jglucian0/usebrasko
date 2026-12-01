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
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import { getStorefrontData } from "@/actions/storefront";
import { readableOn, safePrimaryColor } from "@/core/customer/portal";
import { summarizeOpeningHours } from "@/core/store/hours-summary";
import { defaultLinks, isInternalLink, resolveLinksPage, type LinkIcon } from "@/core/store/links-page";
import { getBrandOrDefault } from "@/infra/brand/get-brand";
import { showcasePalette } from "@/core/storefront/hero";
import { OG_IMAGE } from "@/lib/site";
import { whatsappLink } from "@/lib/utils";

/* Só a loja de marca própria tem estes endereços externos; as demais usam o cardápio do próprio site. */
const FLAGSHIP_MENU_URL = "https://pedido.anota.ai/loja/hamburgueria-passaporte-burguer?f=msa";
const FLAGSHIP_GOOGLE_PLACE_ID = "ChIJXdJk2CbR7JQRPkk5dxkCbH8";
const FLAGSHIP_LOGO = "/logo_passaporteburguer_links.min.webp";

/* Depende do endereço (loja) de cada visita: nunca pode ser servida do cache de outra loja. */
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { brand, logoUrl } = await getBrandOrDefault();
  const title = brand.flagship ? "Passaporte Burguer | Maringá" : brand.name;
  const slogan = brand.slogan ? (brand.flagship ? `${brand.slogan} ✈️` : brand.slogan) : "";
  const image = brand.flagship ? OG_IMAGE : logoUrl ? { url: logoUrl, alt: brand.ogAlt } : null;
  return {
    title: "Links",
    description: `${slogan ? `${slogan} ` : ""}Peça pelo site, fale no WhatsApp, veja como chegar e siga o ${brand.name}.`,
    alternates: { canonical: "/links" },
    openGraph: {
      type: "website",
      locale: "pt_BR",
      url: "/links",
      siteName: brand.name,
      title,
      description: slogan || brand.description,
      ...(image ? { images: [image] } : {}),
    },
    twitter: {
      card: image ? "summary_large_image" : "summary",
      title,
      description: slogan || brand.description,
      ...(image ? { images: [image.url] } : {}),
    },
  };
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

type LinkItem = {
  label: string;
  hint: string;
  href: string;
  icon: LucideIcon;
  external: boolean;
  primary?: boolean;
};

const base =
  "group grid w-full grid-cols-[1.5rem_1fr_1.5rem] items-center gap-3 rounded-xl border px-4 py-4 text-center font-semibold transition duration-200 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400";
const primaryCls = `${base} border-amber-400 bg-[#F59E0B] text-[#0B132B] shadow-lg shadow-amber-500/20 hover:bg-amber-400`;
const secondaryCls = `${base} border-white/10 bg-white/5 text-slate-100 hover:border-amber-400/50 hover:bg-white/10`;

export default async function LinksPage() {
  const [data, found] = await Promise.all([getStorefrontData().catch(() => null), getBrandOrDefault()]);
  const { brand, logoUrl } = found;
  /* Só a Passaporte usa o visual âmbar/azul; as demais lojas usam a cor da própria loja sobre grafite neutro. */
  const accent = brand.flagship ? null : safePrimaryColor(found.primaryColor);
  const primaryStyle = accent ? { backgroundColor: accent, borderColor: accent, color: readableOn(accent) } : undefined;
  const phone = data?.tenant.phoneWhatsapp;
  const hoursLines = data ? summarizeOpeningHours(data.tenant.openingHours) : [];
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(brand.mapsQuery)}`;
  const instagramHandle = brand.instagramUrl ? `@${brand.instagramUrl.replace(/\/+$/, "").split("/").pop()}` : null;

  /* Lojas que não são a de marca própria: a lista é a que o dono editou (ou, sem edição, os links automáticos). */
  const custom = brand.flagship ? null : resolveLinksPage(found.linksPage);
  const customLinks: LinkItem[] | null = brand.flagship
    ? null
    : (custom?.links ?? defaultLinks({ phone, address: brand.address, mapsQuery: brand.mapsQuery, instagramUrl: brand.instagramUrl })).map((l) => ({
        label: l.label,
        hint: l.hint,
        href: l.url,
        icon: ICONS[l.icon],
        external: !isInternalLink(l.url),
        primary: l.highlight,
      }));
  const avatarSrc = custom?.avatarUrl ?? logoUrl;
  /* Textos do cabeçalho da loja: o que o operador/dono definiu ou, no vazio, o automático. */
  const title = brand.flagship ? "Passaporte Burguer | Maringá" : (custom?.title ?? brand.name);
  const tagline = brand.flagship ? brand.slogan : (custom?.tagline ?? brand.slogan);
  const locationText = brand.flagship ? brand.address : (custom?.locationLine ?? brand.address);
  const infoLine = brand.flagship ? null : (custom?.infoLine ?? null);
  const palette = accent ? showcasePalette(accent) : null;

  const flagshipLinks: LinkItem[] = [
    {
      label: "Cardápio Online",
      hint: "Pedir pelo site",
      href: brand.flagship ? FLAGSHIP_MENU_URL : "/",
      icon: UtensilsCrossed,
      external: brand.flagship,
      primary: true,
    },
    ...(phone
      ? [
          {
            label: "Atendimento via WhatsApp",
            hint: "Tire suas dúvidas",
            href: whatsappLink(phone, "Olá! Vim pelo Instagram e gostaria de tirar uma dúvida."),
            icon: MessageCircle,
            external: true,
          },
        ]
      : []),
    ...(brand.address
      ? [{ label: "Como Chegar", hint: "Google Maps", href: mapsUrl, icon: MapPin, external: true }]
      : []),
    ...(brand.instagramUrl
      ? [{ label: "Nosso Instagram", hint: instagramHandle ?? "Instagram", href: brand.instagramUrl, icon: Instagram, external: true }]
      : []),
    ...(brand.flagship
      ? [
          {
            label: "Avalie no Google",
            hint: "Conte como foi sua viagem",
            href: `https://search.google.com/local/writereview?placeid=${FLAGSHIP_GOOGLE_PLACE_ID}`,
            icon: Star,
            external: true,
          },
        ]
      : []),
  ];

  const links = customLinks ?? flagshipLinks;

  return (
    <main
      className={`relative min-h-dvh overflow-hidden text-slate-100 ${brand.flagship ? "bg-[#0B132B]" : ""}`}
      style={accent && palette ? ({ backgroundColor: palette.base, ["--primary" as string]: accent } as React.CSSProperties) : undefined}
    >
      {/* Loja comum: brilho suave na cor da loja atrás da logo e do cabeçalho. */}
      {accent ? (
        <div
          aria-hidden
          data-testid="links-glow"
          className="pointer-events-none absolute inset-0"
          style={{ backgroundImage: "radial-gradient(circle at 50% 16%, color-mix(in srgb, var(--primary) 22%, transparent), transparent 62%)" }}
        />
      ) : null}
      {/* Brilho dourado atrás da logo: identidade da Passaporte. */}
      {brand.flagship ? (
        <div
          aria-hidden
          className="store-glow pointer-events-none absolute left-1/2 top-1/2 h-[42rem] w-[42rem] max-w-[140vw] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(245,158,11,0.14)_0%,rgba(245,158,11,0)_65%)]"
        />
      ) : null}
      <div className="relative mx-auto flex min-h-dvh w-full max-w-sm flex-col items-center justify-center px-4 py-10 text-center sm:max-w-md sm:py-12">
        <div className="flex w-full flex-col items-center gap-8 sm:gap-10">
          <header className="flex w-full flex-col items-center space-y-3 text-center">
            {brand.flagship ? (
              <Image
                src={FLAGSHIP_LOGO}
                alt={`Logo do ${brand.name}`}
                width={512}
                height={512}
                priority
                className="mx-auto block h-32 w-32 rounded-full object-contain sm:h-40 sm:w-40"
              />
            ) : avatarSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatarSrc}
                alt={`Logo do ${brand.name}`}
                data-testid="links-logo"
                className="mx-auto block h-auto w-40 object-contain drop-shadow-[0_6px_24px_rgba(0,0,0,0.45)] sm:w-48"
              />
            ) : null}
            <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              {title}
            </h1>
            {tagline ? (
              <p className="text-sm font-medium text-amber-400" style={accent ? { color: accent } : undefined}>
                {tagline}
                {brand.flagship ? " ✈️" : ""}
              </p>
            ) : null}
            <div className="flex flex-col items-center space-y-1">
              {locationText ? (
                <p className="flex items-center justify-center gap-1.5 text-xs text-slate-400">
                  <MapPin className="h-3.5 w-3.5" aria-hidden /> {locationText}
                </p>
              ) : null}
              {brand.flagship ? (
                <p className="flex items-center justify-center gap-2 text-xs font-light text-slate-400 sm:text-sm">
                  🍞 Presencial &amp; Delivery 🛵
                </p>
              ) : null}
              {infoLine ? (
                <p data-testid="links-info" className="flex items-center justify-center gap-2 text-xs font-light text-slate-400 sm:text-sm">
                  {infoLine}
                </p>
              ) : null}
              {hoursLines.map((line) => (
                <p key={line} className="flex items-center justify-center gap-2 text-xs font-light text-slate-400 sm:text-sm">
                  {line}
                </p>
              ))}
            </div>
          </header>

          <nav aria-label={`Links do ${brand.name}`} className="flex w-full flex-col items-center gap-3">
            {links.map(({ label, hint, href, icon: Icon, external, primary }) => {
              const content = (
                <>
                  <Icon
                    className={`h-6 w-6 shrink-0 ${primary ? "text-[#0B132B]" : "text-amber-400"}`}
                    style={accent ? { color: primary ? "currentColor" : accent } : undefined}
                    aria-hidden
                  />
                  <span className="flex min-w-0 flex-col items-center leading-tight">
                    <span>{label}</span>
                    {hint ? <span className={`text-xs font-normal ${primary ? "text-[#0B132B]/70" : "text-slate-400"}`} style={accent && primary ? { opacity: 0.75 } : undefined}>{hint}</span> : null}
                  </span>
                  <span aria-hidden />
                </>
              );
              const cls = accent ? (primary ? `${base} shadow-lg hover:brightness-110` : `${base} border-white/10 bg-white/[0.04] text-slate-100 backdrop-blur-sm hover:border-[color-mix(in_srgb,var(--primary)_50%,transparent)] hover:bg-white/10`) : primary ? primaryCls : secondaryCls;
              const style = accent && primary ? primaryStyle : undefined;
              return external ? (
                <a key={label} href={href} target="_blank" rel="noopener noreferrer" className={cls} style={style}>
                  {content}
                </a>
              ) : (
                <Link key={label} href={href} className={cls} style={style}>
                  {content}
                </Link>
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
