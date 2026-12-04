import type { Metadata } from "next";

import { FinalCta } from "@/components/marketing/final-cta";
import { Security } from "@/components/marketing/security";
import { CONTAINER, SECTION, SectionHeading } from "@/components/marketing/ui";
import { ABOUT } from "@/data/marketing-content";
import { getSiteContact } from "@/infra/platform-site/contact";
import { platformPageMetadata } from "@/infra/platform-site/metadata";

export function generateMetadata(): Metadata {
  return platformPageMetadata("/sobre", "Sobre nós", ABOUT.intro);
}

export default function AboutPage() {
  return (
    <>
      <section className={SECTION}>
        <div className={CONTAINER}>
          <SectionHeading as="h1" title={ABOUT.title} text={ABOUT.intro} />
        </div>
      </section>
      <section id="origem" className={`border-y border-zinc-200/80 bg-bk-alt ${SECTION}`}>
        <div className={CONTAINER}>
          <SectionHeading title={ABOUT.origin.title} />
          <ol className="mt-14 grid gap-5 lg:grid-cols-3">
            {ABOUT.origin.pillars.map((pillar, i) => (
              <li key={pillar.title} className="rounded-3xl border border-zinc-200/80 bg-white p-8">
                <p className="font-mono text-3xl font-extrabold text-bk-accent">0{i + 1}</p>
                <h3 className="mt-6 text-lg font-extrabold text-zinc-950">{pillar.title}</h3>
                <p className="mt-3 text-sm leading-relaxed text-zinc-600">{pillar.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>
      <section id="valores" className={`bg-white ${SECTION}`}>
        <div className={CONTAINER}>
          <SectionHeading title={ABOUT.valuesTitle} />
          <ul className="mt-14 grid gap-5 sm:grid-cols-2">
            {ABOUT.values.map((value) => (
              <li key={value.title} className="rounded-2xl border border-zinc-200/80 bg-white p-8">
                <h3 className="text-lg font-extrabold">{value.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-600">{value.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>
      <Security />
      <FinalCta contact={getSiteContact()} />
    </>
  );
}
