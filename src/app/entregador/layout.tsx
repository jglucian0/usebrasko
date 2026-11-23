import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

/* App do entregador: instalável (manifesto próprio, escopo só /entregador), sem indexação e sem service worker. */
export const metadata: Metadata = {
  title: "Entregas",
  manifest: "/entregador.webmanifest",
  robots: { index: false, follow: false },
  /* Ícone quadrado do app (o iPhone usa o apple-touch-icon e arredonda sozinho; sem isto cairia no favicon redondo do site). */
  icons: { icon: [{ url: "/entregador/icon-192.png", sizes: "192x192", type: "image/png" }], apple: [{ url: "/entregador/icon-180.png", sizes: "180x180", type: "image/png" }] },
  appleWebApp: { capable: true, title: "Entregas", statusBarStyle: "black-translucent" },
  referrer: "no-referrer",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#071329",
};

export default function CourierLayout({ children }: { children: ReactNode }) {
  return <div className="min-h-dvh bg-[#071329] text-white">{children}</div>;
}
