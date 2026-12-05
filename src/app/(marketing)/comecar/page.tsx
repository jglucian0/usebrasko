import type { Metadata } from "next";

import { LeadForm } from "@/components/marketing/lead-form";
import { CONTAINER, SectionHeading } from "@/components/marketing/ui";
import { parseSimulation } from "@/core/platform-site/lead-context";
import { SIGNUP_PAGE } from "@/data/marketing-content";
import { getSiteContact } from "@/infra/platform-site/contact";
import { platformPageMetadata } from "@/infra/platform-site/metadata";

export function generateMetadata(): Metadata {
  return platformPageMetadata("/comecar", "Começar agora", SIGNUP_PAGE.subtitle);
}

type Props = { searchParams?: Promise<Record<string, string | string[] | undefined>> };

export default async function SignupPage({ searchParams }: Props) {
  const simulation = parseSimulation((await searchParams) ?? {});
  return (
    <section className={`${CONTAINER} !max-w-xl py-20 lg:py-28`}>
      <SectionHeading as="h1" title={SIGNUP_PAGE.title} text={SIGNUP_PAGE.subtitle} />
      <div className="mt-8">
        <LeadForm salesWhatsAppUrl={getSiteContact().salesWhatsAppUrl} simulation={simulation} />
      </div>
    </section>
  );
}
