import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { FeatureView } from "@/components/marketing/feature-page";
import { isFeatureSlug } from "@/core/platform-site/routes";
import { FEATURE_PAGES } from "@/data/marketing-features";
import { getSiteContact } from "@/infra/platform-site/contact";
import { platformPageMetadata } from "@/infra/platform-site/metadata";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  if (!isFeatureSlug(slug)) return {};
  const page = FEATURE_PAGES[slug];
  return platformPageMetadata(`/funcionalidades/${slug}`, page.seoTitle, page.seoDescription);
}

export default async function FeatureRoutePage({ params }: Props) {
  const { slug } = await params;
  if (!isFeatureSlug(slug)) notFound();
  return <FeatureView page={FEATURE_PAGES[slug]} contact={getSiteContact()} />;
}
