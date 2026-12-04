import { Check, Minus } from "lucide-react";

import { CTA } from "@/data/marketing-content";
import type { FeaturePage } from "@/data/marketing-features";
import type { SiteContact } from "@/infra/platform-site/contact";

import { FaqSection } from "./faq";
import { FeatureScreen } from "./feature-screen";
import { FinalCta } from "./final-cta";
import { LeadCta } from "./lead-dialog";
import { ButtonLink, CONTAINER, Eyebrow, Highlight, SECTION, SectionHeading, Steps } from "./ui";

export function FeatureView({ page, contact }: { page: FeaturePage; contact: SiteContact }) {
  const specialist = contact.salesWhatsAppUrl ?? "/comecar";
  /* O quadro de pedidos precisa da largura toda; os demais ficam ao lado do texto. */
  const wide = page.art === "pedidos";
  return (
    <>
      <section className="py-20 lg:py-28">
        <div className={`${CONTAINER} grid items-center gap-16 ${wide ? "text-center" : "lg:grid-cols-2"}`}>
          <div className={wide ? "mx-auto max-w-3xl" : ""}>
            <Eyebrow>{page.label}</Eyebrow>
            <h1 className="mt-5 text-balance text-4xl font-extrabold !leading-[1.15] tracking-tight text-zinc-950 sm:text-5xl">
              <Highlight text={page.title} />
            </h1>
            <p className={`mt-5 max-w-xl text-lg leading-relaxed text-zinc-600 ${wide ? "mx-auto" : ""}`}>{page.subtitle}</p>
            <div className={`mt-10 flex flex-col gap-3 sm:flex-row ${wide ? "justify-center" : ""}`}>
              <LeadCta label={CTA.createStore} salesWhatsAppUrl={contact.salesWhatsAppUrl} />
              <ButtonLink href={specialist} variant="outline">
                {CTA.specialist}
              </ButtonLink>
            </div>
          </div>
          {wide ? (
            <FeatureScreen id={page.art} />
          ) : (
            <div className="min-w-0 rounded-[2rem] bg-bk-accent p-5 sm:p-10">
              <FeatureScreen id={page.art} />
            </div>
          )}
        </div>
      </section>

      <section className={`border-t border-zinc-200/70 bg-bk-alt ${SECTION}`}>
        <ul className={`${CONTAINER} grid gap-6 sm:grid-cols-2`}>
          {page.highlights.map((item) => (
            <li key={item.title} id={item.anchor} className="rounded-2xl border border-zinc-200/80 bg-white p-8">
              <h2 className="text-lg font-extrabold">{item.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600">{item.text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className={SECTION}>
        <div className="mx-auto w-full max-w-4xl px-6">
          <SectionHeading title="Com Brasko e *sem Brasko*" />
          <div className="mt-14 grid gap-12 md:grid-cols-2">
            {[
              { title: "Com Brasko", items: page.compare.with, positive: true },
              { title: "Sem Brasko", items: page.compare.without, positive: false },
            ].map((column) => (
              <div key={column.title}>
                <h3 className={`border-b pb-4 text-sm font-semibold ${column.positive ? "border-zinc-950" : "border-zinc-200 text-zinc-500"}`}>{column.title}</h3>
                <ul className="divide-y divide-zinc-200/70 text-sm">
                  {column.items.map((item) => (
                    <li key={item} className={`flex gap-3 py-4 ${column.positive ? "" : "text-zinc-500"}`}>
                      {column.positive ? <Check aria-hidden className="size-5 shrink-0" /> : <Minus aria-hidden className="size-5 shrink-0 text-zinc-300" />}
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className={`border-y border-zinc-200/70 bg-bk-alt ${SECTION}`}>
        <div className={CONTAINER}>
          <SectionHeading title="Como funciona *na prática*" />
          <Steps items={page.steps} />
        </div>
      </section>

      <FaqSection title="Dúvidas sobre *este módulo*" items={page.faq} specialistHref={specialist} />
      <FinalCta contact={contact} />
    </>
  );
}
