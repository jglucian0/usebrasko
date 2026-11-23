import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

/* App do entregador: instalável (manifesto próprio, escopo só /entregador), sem indexação e sem service worker. */
export const metadata: Metadata = {
  title: "Entregas",
  manifest: "/entregador.webmanifest",
  robots: { index: false, follow: false },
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
