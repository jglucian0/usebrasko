import type { Metadata } from "next";

import { LegalDocument } from "@/components/marketing/legal-document";
import { PLATFORM_TERMS } from "@/data/marketing-legal";
import { platformPageMetadata } from "@/infra/platform-site/metadata";

export function generateMetadata(): Metadata {
  return platformPageMetadata("/termos", PLATFORM_TERMS.title, PLATFORM_TERMS.intro);
}

export default function PlatformTermsPage() {
  return <LegalDocument {...PLATFORM_TERMS} />;
}
