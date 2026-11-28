import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

/* App do entregador: instalável (manifesto próprio, escopo só /entregador), sem indexação e sem service worker. */
export const metadata: Metadata = {
  title: "Entregas",
  manifest: "/entregador.webmanifest",
  robots: { index: false, follow: false },
  /* Ícone quadrado do app (o iPhone usa o apple-touch-icon e arredonda sozinho; sem isto cairia no favicon redondo do site). */
  icons: { icon: [{ url: "/entregador/icon-192.webp", sizes: "192x192", type: "image/webp" }], apple: [{ url: "/entregador/icon-180.webp", sizes: "180x180", type: "image/webp" }] },
  appleWebApp: { capable: true, title: "Entregas", statusBarStyle: "black-translucent" },
  referrer: "no-referrer",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#060E1F",
};

export default function CourierLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-[#060E1F] text-white">
      {/* No iPhone (app instalado) a altura da página não cobre a faixa da barra inferior e aparecia o azul padrão do site.
          Pintar html/body da mesma cor cobre a tela inteira, e o overscroll travado evita o "puxão" que mostrava a faixa. */}
      <style>{`html,body{background:#060E1F !important;overscroll-behavior-y:none}`}</style>
      {children}
    </div>
  );
}
