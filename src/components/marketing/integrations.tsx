/* eslint-disable @next/next/no-img-element */
import { INTEGRATIONS, type Integration } from "@/data/marketing-integrations";

import { CONTAINER, Icon, SECTION, SectionHeading } from "./ui";

function Item({ item }: { item: Integration }) {
  return (
    <li className="flex gap-3">
      {item.logos ? (
        <span aria-hidden className="flex size-11 shrink-0 items-center justify-center gap-0.5 rounded-xl border border-zinc-200 bg-white">
          {item.logos.map((src) => (
            <img key={src} src={src} alt="" loading="lazy" className={`object-contain ${item.wide ? "w-9" : item.logos.length > 1 ? "size-[18px]" : "size-6"}`} />
          ))}
        </span>
      ) : (
        <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-xl bg-orange-50 text-orange-700">
          <Icon name={item.icon} className="size-5" />
        </span>
      )}
      <div className="min-w-0">
        <h4 className="text-sm font-extrabold leading-snug text-zinc-950">{item.name}</h4>
        <p className="mt-0.5 text-[13px] leading-snug text-zinc-600">{item.text}</p>
      </div>
    </li>
  );
}

/** O núcleo Brasko no centro e os grupos de integração em volta; no celular, em coluna com o núcleo no topo. */
export function Integrations() {
  return (
    <section id="integracoes" className={`border-t border-zinc-200/80 bg-bk-alt ${SECTION}`}>
      <div className={CONTAINER}>
        <SectionHeading title={INTEGRATIONS.title} text={INTEGRATIONS.text} />
        <div className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <div className="brasko-dark grid min-h-40 place-items-center rounded-3xl border border-zinc-800 p-6 md:col-span-2 lg:col-span-1 lg:col-start-2 lg:row-start-1">
            <div className="text-center">
              <img src="/brasko/brasko-horizontal-negativo.webp" alt="Brasko" className="mx-auto h-9 w-auto" />
              <p className="mt-3 font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-orange-400">{INTEGRATIONS.eyebrow}</p>
            </div>
          </div>
          {INTEGRATIONS.groups.map((group) => (
            <div key={group.title} className="rounded-3xl border border-zinc-200/80 bg-white p-6">
              <h3 className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.15em] text-zinc-500">
                <i aria-hidden className="size-1.5 rounded-full bg-bk-accent" />
                {group.title}
              </h3>
              <ul className="mt-5 space-y-4">
                {group.items.map((item) => (
                  <Item key={item.name} item={item} />
                ))}
              </ul>
            </div>
          ))}
        </div>
        <p className="mt-8 text-center text-xs text-zinc-500">{INTEGRATIONS.note}</p>
      </div>
    </section>
  );
}
