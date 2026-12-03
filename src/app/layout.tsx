import type { Metadata, Viewport } from "next";
import { Oswald, Plus_Jakarta_Sans, Poppins } from "next/font/google";
import type { ReactNode } from "react";

import { headers } from "next/headers";

import { PLATFORM_BRAND } from "@/core/brand/store-brand";
import { BRASKO_STAFF_THEME, buildThemeCss, isBraskoStaffPath, isStorefrontPath, resolveSiteTheme } from "@/core/brand/store-theme";
import { getRequestBrand } from "@/infra/brand/get-brand";
import { getSiteIcons } from "@/infra/brand/icons";
import { getHostTarget } from "@/infra/tenant/resolve";
import { OG_IMAGE, SITE_URL } from "@/lib/site";

import { AdPixels } from "@/components/analytics/ad-pixels";
import { AttributionCapture } from "@/components/analytics/attribution-capture";

import "./globals.css";
import { PASSPORT_TEXT } from "@/core/themes/passport-travel/identity";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const oswald = Oswald({
  subsets: ["latin"],
  variable: "--font-display",
  weight: ["500", "600", "700"],
  display: "swap",
});

const poppins = Poppins({
  subsets: ["latin"],
  variable: "--font-poppins",
  weight: ["800"],
  display: "swap",
});

/** Metadados da loja que atende o endereço; o painel único usa a marca da plataforma. */
export async function generateMetadata(): Promise<Metadata> {
  const target = await getHostTarget().catch(() => null);
  const found = target?.kind === "PANEL" ? null : await getRequestBrand();

  const icons = await getSiteIcons(!found);

  if (!found) {
    const title = `${PLATFORM_BRAND.name} | ${PLATFORM_BRAND.slogan}`;
    return {
      metadataBase: new URL(SITE_URL),
      title: { default: title, template: `%s | ${PLATFORM_BRAND.name}` },
      applicationName: PLATFORM_BRAND.name,
      icons,
      robots: { index: false, follow: false },
    };
  }

  const { brand, origin, logoUrl } = found;
  const image = brand.flagship ? OG_IMAGE : logoUrl ? { url: logoUrl, alt: brand.ogAlt } : null;
  return {
    metadataBase: new URL(origin),
    title: { default: brand.title, template: `%s | ${brand.name}` },
    description: brand.description,
    keywords: brand.keywords,
    applicationName: brand.name,
    icons,
    alternates: { canonical: "/" },
    robots: { index: true, follow: true },
    openGraph: {
      type: "website",
      locale: "pt_BR",
      url: "/",
      siteName: brand.name,
      title: brand.title,
      description: brand.description,
      ...(image ? { images: [image] } : {}),
    },
    twitter: {
      card: image ? "summary_large_image" : "summary",
      title: brand.title,
      description: brand.description,
      ...(image ? { images: [image.url] } : {}),
    },
    // Verificação de domínio da Meta (Business Manager): só da loja de marca própria.
    ...(brand.flagship ? { other: { "facebook-domain-verification": PASSPORT_TEXT.facebookDomainVerification } } : {}),
  };
}

/** Cor da barra do navegador: a de marca própria mantém a dela; cada loja usa a cor escura do próprio tema. */
export async function generateViewport(): Promise<Viewport> {
  const theme = await storefrontTheme();
  return { width: "device-width", initialScale: 1, themeColor: theme?.dark ?? (await getRequestBrand().then((f) => (f?.brand.flagship ? "#03257a" : "#121417"))) };
}

/** Tema do site do cliente (cadastrado, ou derivado da cor da loja) e só nas páginas do cliente (nunca painel/equipe). */
async function storefrontTheme() {
  try {
    const pathname = (await headers()).get("x-pathname");
    if (isBraskoStaffPath(pathname)) return BRASKO_STAFF_THEME;
    if (!isStorefrontPath(pathname)) return null;
    const found = await getRequestBrand();
    return found ? resolveSiteTheme(found) : null;
  } catch {
    return null;
  }
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const theme = await storefrontTheme();
  return (
    <html
      lang="pt-BR"
      data-scroll-behavior="smooth"
      data-store-theme={theme ? "on" : undefined}
      className={`dark ${jakarta.variable} ${oswald.variable} ${poppins.variable}`}
    >
      {theme ? <head><style id="store-theme" dangerouslySetInnerHTML={{ __html: buildThemeCss(theme) }} /></head> : null}
      <body className="min-h-dvh bg-background">
        {children}
        <AttributionCapture />
        <AdPixels />
      </body>
    </html>
  );
}
