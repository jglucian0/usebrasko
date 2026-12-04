import type { Metadata } from "next";

import { MarketingHome } from "@/components/marketing/home";
import { buildPlatformHomeMetadata, platformOrigin } from "@/core/seo/platform";
import { getSiteContact } from "@/infra/platform-site/contact";

export function generateMetadata(): Metadata {
  return buildPlatformHomeMetadata(platformOrigin(process.env.PLATFORM_BASE_DOMAIN));
}

/** Página inicial de usebrasko.com.br (o middleware reescreve "/" para cá). */
export default function PlatformHomePage() {
  return <MarketingHome origin={platformOrigin(process.env.PLATFORM_BASE_DOMAIN)} contact={getSiteContact()} />;
}
