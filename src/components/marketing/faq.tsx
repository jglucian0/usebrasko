import { Plus } from "lucide-react";
import Link from "next/link";

import { CTA, FAQ_MORE, type FaqItem } from "@/data/marketing-content";

import { SECTION, SectionHeading } from "./ui";

/** Acordeão nativo (<details>) em duas colunas: abre sem JavaScript. */
export function FaqSection({ title, items, specialistHref }: { title: string; items: FaqItem[]; specialistHref: string }) {
  const external = specialistHref.startsWith("https://wa.me/");
  const half = Math.ceil(items.length / 2);
  return (
    <section id="faq" className={`bg-white ${SECTION}`}>
      <div className="mx-auto w-full max-w-6xl px-6">
        <SectionHeading title={title} />
        <div className="brasko-faq mt-12 grid items-start gap-3 md:grid-cols-2">
          {[items.slice(0, half), items.slice(half)].map((column, i) => (
            <div key={i} className="grid gap-3">
              {column.map((item) => (
                <details key={item.question} className="group rounded-2xl border border-zinc-200/80 bg-white open:bg-bk-alt">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 text-[15px] font-bold text-zinc-950">
                    {item.question}
                    <Plus aria-hidden className="size-5 shrink-0 text-zinc-400 transition-transform duration-300 group-open:rotate-45 group-open:text-bk-accent" />
                  </summary>
                  <div className="px-5 pb-5 text-sm leading-relaxed text-zinc-600">{item.answer}</div>
                </details>
              ))}
            </div>
          ))}
        </div>
        <p className="mt-8 text-center text-sm text-zinc-600">
          {FAQ_MORE}{" "}
          <Link href={specialistHref} className="font-bold text-zinc-950 underline underline-offset-4" {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
            {CTA.specialist}
          </Link>
        </p>
      </div>
    </section>
  );
}
