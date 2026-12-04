import type { Metadata } from "next";

import { FaqSection } from "@/components/marketing/faq";
import { FinalCta } from "@/components/marketing/final-cta";
import { LossCalculator } from "@/components/marketing/loss-calculator";
import { Pricing, PricingPromises } from "@/components/marketing/pricing";
import { CONTAINER, SECTION, SectionHeading } from "@/components/marketing/ui";
import { FAQ, FAQ_TITLE, PLANS_EXTRAS, PLANS_PAGE } from "@/data/marketing-content";
import { getSiteContact } from "@/infra/platform-site/contact";
import { platformPageMetadata } from "@/infra/platform-site/metadata";

export function generateMetadata(): Metadata {
  return platformPageMetadata("/planos", "Planos e simulador de economia", PLANS_PAGE.subtitle);
}

export default function PlansPage() {
  const contact = getSiteContact();
  return (
    <>
      <section id="plano" className="bg-white pt-16 lg:pt-20">
        <div className={CONTAINER}>
          <SectionHeading as="h1" title={PLANS_PAGE.title} text={PLANS_PAGE.subtitle} />
        </div>
        <div className="mt-12 bg-bk-alt py-10 lg:py-14">
          <Pricing salesWhatsAppUrl={contact.salesWhatsAppUrl} />
        </div>
        <div className="-mt-14">
          <PricingPromises />
        </div>
      </section>
      <section className={`bg-white ${SECTION}`}>
        <div className={CONTAINER}>
          <SectionHeading title={PLANS_PAGE.lossTitle} text={PLANS_PAGE.lossText} />
          <div className="mt-14">
            <LossCalculator salesWhatsAppUrl={contact.salesWhatsAppUrl} />
          </div>
        </div>
      </section>
      <section id="a-parte" className={`border-t border-zinc-200/80 bg-bk-alt ${SECTION}`}>
        <div className={CONTAINER}>
          <SectionHeading title={PLANS_EXTRAS.title} text={PLANS_EXTRAS.text} />
          <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {PLANS_EXTRAS.items.map((item) => (
              <li key={item.title} className="rounded-2xl border border-dashed border-zinc-300 bg-white p-6">
                <h3 className="font-extrabold">{item.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-zinc-600">{item.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>
      <FaqSection title={FAQ_TITLE} items={FAQ.slice(0, 6)} specialistHref={contact.salesWhatsAppUrl ?? "/comecar"} />
      <FinalCta contact={contact} />
    </>
  );
}
