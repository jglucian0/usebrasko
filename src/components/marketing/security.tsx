import { SECURITY } from "@/data/marketing-content";

import { H2, Highlight } from "./ui";

/** Cartão carvão sobre fundo branco, com os três cuidados numerados. */
export function Security() {
  return (
    <section id="seguranca" className="bg-white px-3 py-16 sm:px-6 lg:py-24">
      <div className="mx-auto w-full max-w-7xl rounded-[2rem] bg-bk-dark px-6 py-14 text-white sm:rounded-[2.5rem] sm:px-12 lg:px-16 lg:py-20">
        <p className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-zinc-300">
          <i aria-hidden className="size-1.5 rounded-full bg-bk-accent" />
          {SECURITY.eyebrow}
        </p>
        <h2 className={`${H2} mt-8 max-w-4xl text-balance lg:text-5xl`}>
          <Highlight text={SECURITY.title} />
        </h2>
        <p className="mt-5 max-w-2xl text-lg leading-relaxed text-zinc-400">{SECURITY.text}</p>
        <ul className="mt-14 grid gap-5 md:grid-cols-3">
          {SECURITY.pillars.map((pillar) => (
            <li key={pillar.number} className="rounded-2xl border border-white/10 bg-white/[0.03] p-7">
              <p className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-zinc-500">
                <i aria-hidden className="size-1.5 rounded-full bg-bk-accent" />
                {pillar.number} · {pillar.label}
              </p>
              <h3 className="mt-6 text-lg font-extrabold">{pillar.title}</h3>
              <p className="mt-3 text-sm leading-relaxed text-zinc-400">{pillar.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
