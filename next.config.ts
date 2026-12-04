import type { NextConfig } from "next";

import { acceptedMediaHosts, mediaOrigins } from "./src/core/media/urls";

const isDev = process.env.NODE_ENV !== "production";

/** Origem (esquema + host) de uma URL de env, ou null se ausente/inválida. */
function originOf(value: string | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value.replace(/\{[^}]*\}/g, "0")).origin;
  } catch {
    return null;
  }
}

/* Upload direto do navegador ao R2 (PUT na URL pré-assinada): precisa estar no connect-src. */
const r2UploadOrigin = process.env.R2_ACCOUNT_ID
  ? `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`
  : "https://*.r2.cloudflarestorage.com";

const imageOrigins = [
  "https://ibasemaps-api.arcgis.com",
  /* CDN da plataforma + o antigo (transição) + R2_PUBLIC_URL + MEDIA_EXTRA_HOSTS: nenhuma imagem quebra. */
  ...mediaOrigins({ publicBase: process.env.R2_PUBLIC_URL, extraHosts: process.env.MEDIA_EXTRA_HOSTS }),
  originOf(process.env.R2_PUBLIC_URL),
  originOf(process.env.NEXT_PUBLIC_MAP_TILES_URL) ?? "https://tile.openstreetmap.org",
].filter((o): o is string => o !== null);

/**
 * CSP sem nonce: o Next injeta scripts inline de hidratação, então `script-src` precisa de
 * 'unsafe-inline' (e 'unsafe-eval' só em dev). O ganho está nas demais diretivas:
 * sem plugins, sem framing, sem base/form hijack e conexões restritas à própria origem.
 */
// Meta Pixel / GA4: cada loja cadastra o próprio id no painel, então os domínios ficam sempre na política (montada no build).
const adScripts = ["https://connect.facebook.net", "https://www.googletagmanager.com"];
const adConnect = [
  "https://www.facebook.com https://connect.facebook.net",
  "https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com",
];
const adImages = ["https://www.facebook.com", "https://www.google-analytics.com https://www.googletagmanager.com"];

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com https://static.cloudflareinsights.com ${adScripts.join(" ")}${isDev ? " 'unsafe-eval'" : ""}`,
  "frame-src https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${imageOrigins.join(" ")} ${adImages.join(" ")}`.trim(),
  "font-src 'self' data:",
  /* Vídeos (depoimentos do site institucional): própria origem ou CDN de mídia. */
  `media-src 'self' ${mediaOrigins({ publicBase: process.env.R2_PUBLIC_URL, extraHosts: process.env.MEDIA_EXTRA_HOSTS }).join(" ")}`,
  `connect-src 'self' ${r2UploadOrigin} https://challenges.cloudflare.com https://cloudflareinsights.com ${adConnect.join(" ")}${isDev ? " ws: wss:" : ""}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  images: {
    unoptimized: true,
    remotePatterns: acceptedMediaHosts({ publicBase: process.env.R2_PUBLIC_URL, extraHosts: process.env.MEDIA_EXTRA_HOSTS }).map((hostname) => ({ protocol: "https" as const, hostname })),
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          { key: "Content-Security-Policy", value: csp },
          {
            key: "Permissions-Policy",
            value:
              "geolocation=(self), camera=(self), microphone=(), payment=(), usb=(), interest-cohort=()",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
