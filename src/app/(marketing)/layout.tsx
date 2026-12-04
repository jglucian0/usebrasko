import type { Viewport } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { MarketingShell } from "@/components/marketing/marketing-shell";
import { getSiteContact } from "@/infra/platform-site/contact";
import { getRequestSite } from "@/infra/seo/request-seo";

export const dynamic = "force-dynamic";

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#FFFFFF" };

/** Site institucional: só existe no domínio raiz da plataforma. Em loja, painel ou endereço desconhecido é 404. */
export default async function MarketingLayout({ children }: { children: ReactNode }) {
  if ((await getRequestSite()).kind !== "PLATFORM") notFound();
  return <MarketingShell contact={getSiteContact()}>{children}</MarketingShell>;
}
