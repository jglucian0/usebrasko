import type { Metadata } from "next";

import { LegalDocument } from "@/components/marketing/legal-document";
import { PLATFORM_PRIVACY } from "@/data/marketing-legal";
import { platformPageMetadata } from "@/infra/platform-site/metadata";

export function generateMetadata(): Metadata {
  return platformPageMetadata("/privacidade", PLATFORM_PRIVACY.title, PLATFORM_PRIVACY.intro);
}

export default function PlatformPrivacyPage() {
  return <LegalDocument {...PLATFORM_PRIVACY} />;
}
