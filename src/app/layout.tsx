import type { Metadata, Viewport } from "next";
import { Oswald, Plus_Jakarta_Sans, Poppins } from "next/font/google";
import type { ReactNode } from "react";

import { PLATFORM_BRAND } from "@/core/brand/store-brand";
import { getRequestBrand } from "@/infra/brand/get-brand";
import { getSiteIcons } from "@/infra/brand/icons";
import { getHostTarget } from "@/infra/tenant/resolve";
import { OG_IMAGE, SITE_URL } from "@/lib/site";

import { AdPixels } from "@/components/analytics/ad-pixels";
import { AttributionCapture } from "@/components/analytics/attribution-capture";

import "./globals.css";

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
    ...(brand.flagship ? { other: { "facebook-domain-verification": "0x1wg78yct78x4mc2qqaeqkqnfnfrf" } } : {}),
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#03257a",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" data-scroll-behavior="smooth" className={`dark ${jakarta.variable} ${oswald.variable} ${poppins.variable}`}>
      <body className="min-h-dvh bg-background">
        {children}
        <AttributionCapture />
        <AdPixels />
      </body>
    </html>
  );
}
