import type { Metadata, Viewport } from "next";
import { Oswald, Plus_Jakarta_Sans, Poppins } from "next/font/google";
import type { ReactNode } from "react";

import { headers } from "next/headers";

import { PLATFORM_BRAND } from "@/core/brand/store-brand";
import { BRASKO_STAFF_THEME, buildThemeCss, isBraskoStaffPath, isStorefrontPath, resolveSiteTheme } from "@/core/brand/store-theme";
import { getRequestBrand } from "@/infra/brand/get-brand";
import { getSiteIcons } from "@/infra/brand/icons";
import { buildPlatformMetadata } from "@/core/seo/platform";
import { buildStoreBaseMetadata } from "@/core/seo/tenant-seo";
import { getRequestSite } from "@/infra/seo/request-seo";
import { getHostTarget } from "@/infra/tenant/resolve";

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

/**
 * Base do endereço acessado: raiz = Brasko (software), loja = só o cadastro dela, painel/sem loja = fora dos
 * buscadores. A URL canônica é declarada por cada página pública, nunca aqui (senão toda página herdaria "/").
 */
export async function generateMetadata(): Promise<Metadata> {
  const site = await getRequestSite();
  if (site.kind === "PLATFORM") return buildPlatformMetadata(site.origin, await getSiteIcons(true));

  if (site.kind === "STORE") {
    const { seo, canonical, found } = site.store;
    return {
      ...buildStoreBaseMetadata(seo, canonical, await getSiteIcons(false)),
      // Verificação de domínio da Meta (Business Manager): só da loja de marca própria.
      ...(found.brand.flagship ? { other: { "facebook-domain-verification": PASSPORT_TEXT.facebookDomainVerification } } : {}),
    };
  }

  /* painel.<domínio da loja> usa os ícones da loja; o painel único e o endereço sem loja, os da plataforma. */
  const target = await getHostTarget().catch(() => null);
  const title = `${PLATFORM_BRAND.name} | ${PLATFORM_BRAND.slogan}`;
  return {
    metadataBase: new URL(site.origin),
    title: { default: title, template: `%s | ${PLATFORM_BRAND.name}` },
    applicationName: PLATFORM_BRAND.name,
    icons: await getSiteIcons(target?.kind !== "PANEL_OF_DOMAIN"),
    robots: { index: false, follow: false },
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
