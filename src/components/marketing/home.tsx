import { Check, X } from "lucide-react";

import { JsonLd } from "@/components/seo/json-ld";
import { buildPlatformJsonLd } from "@/core/seo/platform";
import { BOARD_DEMO, COMPARISON, CTA, FAQ, FAQ_TITLE, HERO, ONBOARDING, PROOF, type ComparisonCell } from "@/data/marketing-content";
import type { SiteContact } from "@/infra/platform-site/contact";

import { AdminDemo } from "./admin-demo";
import { FaqSection } from "./faq";
import { FinalCta } from "./final-cta";
import { Integrations } from "./integrations";
import { Journey } from "./journey";
import { LeadCta } from "./lead-dialog";
import { MaluSection } from "./malu-section";
import { PlanTeaser } from "./plan-teaser";
import { Security } from "./security";
import { Showcase } from "./showcase";
import { Stories } from "./stories";
import { ButtonLink, CONTAINER, Highlight, Icon, SECTION, SectionHeading } from "./ui";

function Hero({ contact }: { contact: SiteContact }) {
  return (
    <section id="inicio" className="bg-white pb-12 pt-14 lg:pt-20">
      <div className="mx-auto w-full max-w-5xl px-4 text-center sm:px-6">
        <p className="inline-block rounded-full border border-orange-200 bg-orange-50 px-4 py-2 text-[11px] font-extrabold uppercase leading-relaxed tracking-wider text-orange-800">{HERO.badge}</p>
        <h1 className="mt-6 text-balance text-[2.1rem] font-extrabold !leading-[1.12] tracking-tight text-zinc-950 sm:text-5xl lg:text-6xl">
          <Highlight text={HERO.title} />
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-balance leading-relaxed text-zinc-600 sm:text-lg">{HERO.subtitle}</p>
        <div className="mt-9 flex flex-col justify-center gap-3 sm:flex-row sm:flex-wrap">
          <LeadCta label={CTA.createStore} salesWhatsAppUrl={contact.salesWhatsAppUrl} />
          <ButtonLink href="/planos" variant="outline">
            {CTA.plans}
          </ButtonLink>
          {contact.salesWhatsAppUrl ? (
            <ButtonLink href={contact.salesWhatsAppUrl} variant="outline">
              {CTA.whatsapp}
            </ButtonLink>
          ) : null}
        </div>
        <ul className="mt-8 flex flex-col items-center justify-center gap-3 text-xs font-extrabold uppercase tracking-wide text-zinc-800 sm:flex-row sm:flex-wrap sm:gap-7">
          {HERO.seals.map((seal) => (
            <li key={seal} className="flex items-center gap-2">
              <Check aria-hidden className="size-4 text-emerald-500" strokeWidth={3.5} />
              {seal}
            </li>
          ))}
        </ul>
      </div>
      <figure className="mx-auto mt-14 w-full max-w-7xl px-3 sm:px-6">
        <AdminDemo />
        <figcaption className="mt-4 text-center text-xs text-zinc-500">
          {BOARD_DEMO.caption} {HERO.sealNote}
        </figcaption>
      </figure>
    </section>
  );
}

function Proof() {
  return (
    <section id="indicadores" className={`bg-white ${SECTION}`}>
      <div className={CONTAINER}>
        <SectionHeading title={PROOF.title} text={PROOF.text} />
        <ul className="mt-8 flex flex-wrap justify-center gap-2.5">
          {PROOF.segments.map((segment) => (
            <li key={segment} className="rounded-full border border-zinc-200/80 bg-bk-alt px-5 py-2.5 text-sm font-bold text-zinc-700">
              {segment}
            </li>
          ))}
        </ul>
        <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PROOF.kpis.map((kpi) => (
            <li key={kpi.value} className="rounded-3xl border border-zinc-200/80 bg-white p-7 text-center shadow-sm">
              <p className="text-4xl font-extrabold tracking-tight text-bk-accent lg:text-5xl">{kpi.value}</p>
              <p className="mt-3 text-sm font-semibold leading-snug text-zinc-600">{kpi.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Cell({ cell, own }: { cell: ComparisonCell; own: boolean }) {
  const Mark = cell.ok ? Check : X;
  return (
    <td className={`px-1.5 py-5 text-center align-middle sm:px-3 ${own ? "bg-orange-50" : ""}`}>
      <Mark aria-hidden className={`mx-auto size-5 ${!cell.ok ? "text-zinc-300" : own ? "text-emerald-600" : "text-zinc-500"}`} strokeWidth={3} />
      <span className={`mt-1.5 block text-[11px] leading-snug sm:text-[13px] ${own ? "font-extrabold text-zinc-950" : "text-zinc-500"}`}>{cell.text}</span>
    </td>
  );
}

function Comparison() {
  return (
    <section id="comparativo" className={`bg-white ${SECTION}`}>
      <div className="mx-auto w-full max-w-5xl px-3 sm:px-6">
        <SectionHeading title={COMPARISON.title} />
        <div className="mt-12 overflow-hidden rounded-3xl border border-zinc-200/80">
          <table className="w-full table-fixed border-collapse text-sm">
            <thead>
              <tr>
                <th scope="col" className="w-[31%] sm:w-[37%]">
                  <span className="sr-only">Critério</span>
                </th>
                {COMPARISON.columns.map((column, i) => (
                  <th key={column} scope="col" className={`break-words px-1 py-4 text-[11px] sm:px-3 sm:text-sm ${i === 0 ? "bg-bk-accent font-extrabold text-white" : "font-bold text-zinc-600"}`}>
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200/80 border-t border-zinc-200/80">
              {COMPARISON.rows.map((row) => (
                <tr key={row.topic}>
                  <th scope="row" className="break-words py-5 pl-3 pr-2 text-left text-[11px] font-bold text-zinc-950 sm:pl-6 sm:text-sm">
                    {row.topic}
                  </th>
                  {row.cells.map((cell, i) => (
                    <Cell key={COMPARISON.columns[i]} cell={cell} own={i === 0} />
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-5 text-center text-xs text-zinc-500">{COMPARISON.note}</p>
      </div>
    </section>
  );
}

function Onboarding() {
  return (
    <section id="implantacao" className={`border-b border-zinc-200/80 bg-bk-alt ${SECTION}`}>
      <div className={CONTAINER}>
        <SectionHeading title={ONBOARDING.title} text={ONBOARDING.text} />
        <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {ONBOARDING.cards.map((card) => (
            <li key={card.title} className="rounded-3xl border border-zinc-200/80 bg-white p-7">
              <span className="grid size-12 place-items-center rounded-2xl bg-orange-50 text-bk-accent">
                <Icon name={card.icon} className="size-6" />
              </span>
              <h3 className="mt-5 font-extrabold text-zinc-950">{card.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600">{card.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function MarketingHome({ origin, contact }: { origin: string; contact: SiteContact }) {
  return (
    <>
      <JsonLd data={buildPlatformJsonLd(origin)} />
      <Hero contact={contact} />
      <Showcase />
      <PlanTeaser salesWhatsAppUrl={contact.salesWhatsAppUrl} />
      <Proof />
      <MaluSection />
      <Journey />
      <Integrations />
      <Stories />
      <Comparison />
      <Security />
      <Onboarding />
      <FaqSection title={FAQ_TITLE} items={FAQ} specialistHref={contact.salesWhatsAppUrl ?? "/comecar"} />
      <FinalCta contact={contact} />
    </>
  );
}
