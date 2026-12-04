import type { Metadata } from "next";

import { LeadForm } from "@/components/marketing/lead-form";
import { CONTAINER, SectionHeading } from "@/components/marketing/ui";
import { SIGNUP_PAGE } from "@/data/marketing-content";
import { getSiteContact } from "@/infra/platform-site/contact";
import { platformPageMetadata } from "@/infra/platform-site/metadata";

export function generateMetadata(): Metadata {
  return platformPageMetadata("/comecar", "Começar agora", SIGNUP_PAGE.subtitle);
}

export default function SignupPage() {
  return (
    <section className={`${CONTAINER} !max-w-xl py-20 lg:py-28`}>
      <SectionHeading as="h1" title={SIGNUP_PAGE.title} text={SIGNUP_PAGE.subtitle} />
      <div className="mt-8">
        <LeadForm salesWhatsAppUrl={getSiteContact().salesWhatsAppUrl} />
      </div>
    </section>
  );
}
