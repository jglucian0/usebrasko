import { Check } from "lucide-react";

import { CTA, FINAL_CTA } from "@/data/marketing-content";
import type { SiteContact } from "@/infra/platform-site/contact";

import { LeadCta } from "./lead-dialog";
import { ButtonLink, H2, Highlight } from "./ui";

/** Fecho em carvão com acentos em brasa e o que já vem incluso. */
export function FinalCta({ contact }: { contact: SiteContact }) {
  return (
    <section id="comecar" className="bg-white px-3 py-12 sm:px-6 lg:py-20">
      <div className="brasko-dark relative mx-auto grid w-full max-w-6xl items-center gap-10 overflow-hidden rounded-[2rem] border border-zinc-800 p-7 sm:rounded-[2.5rem] sm:p-12 lg:grid-cols-2">
        <div aria-hidden className="brasko-ember pointer-events-none absolute inset-0" />
        <div className="relative">
          <h2 className={`${H2} text-balance`}><Highlight text={FINAL_CTA.title} /></h2>
          <p className="mt-4 max-w-md text-lg text-zinc-300">{FINAL_CTA.text}</p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <LeadCta label={CTA.createStore} salesWhatsAppUrl={contact.salesWhatsAppUrl} />
            <ButtonLink href={contact.salesWhatsAppUrl ?? "/comecar"} variant="ghost">
              {CTA.specialist}
            </ButtonLink>
          </div>
        </div>
        <div className="relative rounded-3xl bg-white p-6 text-zinc-950 sm:p-8">
          <h3 className="text-lg font-extrabold">{FINAL_CTA.includedTitle}</h3>
          <ul className="mt-5 space-y-3 text-sm font-semibold">
            {FINAL_CTA.included.map((item) => (
              <li key={item} className="flex gap-3">
                <Check aria-hidden className="size-5 shrink-0 text-bk-accent" strokeWidth={3} />
                {item}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
