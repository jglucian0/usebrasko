import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { getAppIcons } from "@/infra/brand/icons";

/* App do entregador: instalável (manifesto próprio, escopo só /entregador), sem indexação e sem service worker. */
export async function generateMetadata(): Promise<Metadata> {
  return {
    title: "Entregas",
    manifest: "/entregador.webmanifest",
    robots: { index: false, follow: false },
    /* Ícone quadrado do app: o da loja (ou o da Brasko sem logo); o iPhone arredonda sozinho. */
    icons: await getAppIcons("entregador"),
    appleWebApp: { capable: true, title: "Entregas", statusBarStyle: "black-translucent" },
    referrer: "no-referrer",
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0C0E11",
};

export default function CourierLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-[#0C0E11] text-white">
      {/* No iPhone (app instalado) a altura da página não cobre a faixa da barra inferior e aparecia o azul padrão do site.
          Pintar html/body da mesma cor cobre a tela inteira, e o overscroll travado evita o "puxão" que mostrava a faixa. */}
      <style>{`html,body{background:#0C0E11 !important;overscroll-behavior-y:none}`}</style>
      {children}
    </div>
  );
}
