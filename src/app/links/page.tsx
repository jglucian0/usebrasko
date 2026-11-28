import {
  MapPin,
  MessageCircle,
  Instagram,
  Star,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import { getStorefrontData } from "@/actions/storefront";
import { summarizeOpeningHours } from "@/core/store/hours-summary";
import { getBrandOrDefault } from "@/infra/brand/get-brand";
import { OG_IMAGE } from "@/lib/site";
import { whatsappLink } from "@/lib/utils";

/* Só a loja de marca própria tem estes endereços externos; as demais usam o cardápio do próprio site. */
const FLAGSHIP_MENU_URL = "https://pedido.anota.ai/loja/hamburgueria-passaporte-burguer?f=msa";
const FLAGSHIP_GOOGLE_PLACE_ID = "ChIJXdJk2CbR7JQRPkk5dxkCbH8";
const FLAGSHIP_LOGO = "/logo_passaporteburguer_links.min.webp";

export async function generateMetadata(): Promise<Metadata> {
  const { brand, logoUrl } = await getBrandOrDefault();
  const title = brand.flagship ? "Passaporte Burguer | Maringá" : brand.name;
  const slogan = brand.slogan ? `${brand.slogan} ✈️` : "";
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
  const [data, { brand, logoUrl }] = await Promise.all([getStorefrontData().catch(() => null), getBrandOrDefault()]);
  const phone = data?.tenant.phoneWhatsapp;
  const hoursLines = data ? summarizeOpeningHours(data.tenant.openingHours) : [];
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(brand.mapsQuery)}`;
  const instagramHandle = brand.instagramUrl ? `@${brand.instagramUrl.replace(/\/+$/, "").split("/").pop()}` : null;

  const links: LinkItem[] = [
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

  return (
    <main className="relative min-h-dvh overflow-hidden bg-[#0B132B] text-slate-100">
      {/* Brilho dourado atrás da logo: ancora o centro visual da página. */}
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-1/2 h-[42rem] w-[42rem] max-w-[140vw] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(245,158,11,0.14)_0%,rgba(245,158,11,0)_65%)]"
      />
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
            ) : logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={logoUrl}
                alt={`Logo do ${brand.name}`}
                className="mx-auto block h-32 w-32 rounded-full bg-white object-contain p-2 sm:h-40 sm:w-40"
              />
            ) : null}
            <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              {brand.flagship ? "Passaporte Burguer | Maringá" : brand.name}
            </h1>
            {brand.slogan ? <p className="text-sm font-medium text-amber-400">{brand.slogan} ✈️</p> : null}
            <div className="flex flex-col items-center space-y-1">
              {brand.address ? (
                <p className="flex items-center justify-center gap-1.5 text-xs text-slate-400">
                  <MapPin className="h-3.5 w-3.5" aria-hidden /> {brand.address}
                </p>
              ) : null}
              {brand.flagship ? (
                <p className="flex items-center justify-center gap-2 text-xs font-light text-slate-400 sm:text-sm">
                  🍞 Presencial &amp; Delivery 🛵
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
                  <Icon className={`h-6 w-6 shrink-0 ${primary ? "text-[#0B132B]" : "text-amber-400"}`} aria-hidden />
                  <span className="flex min-w-0 flex-col items-center leading-tight">
                    <span>{label}</span>
                    <span className={`text-xs font-normal ${primary ? "text-[#0B132B]/70" : "text-slate-400"}`}>{hint}</span>
                  </span>
                  <span aria-hidden />
                </>
              );
              const cls = primary ? primaryCls : secondaryCls;
              return external ? (
                <a key={label} href={href} target="_blank" rel="noopener noreferrer" className={cls}>
                  {content}
                </a>
              ) : (
                <Link key={label} href={href} className={cls}>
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
