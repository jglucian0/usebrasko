/* eslint-disable @next/next/no-img-element */
import type { CSSProperties } from "react";

import { INTEGRATIONS, type OrbitIntegration } from "@/data/marketing-journey";

import { CONTAINER, H2, Highlight, SECTION } from "./ui";

/** Distância do centro até os cartões, em % do quadrado. */
const RADIUS = 40;

/** Posição do cartão `index` no círculo, começando no topo e seguindo o relógio. Arredondada para o HTML ficar estável. */
function position(index: number, total: number) {
  const angle = (index / total) * 2 * Math.PI - Math.PI / 2;
  const round = (n: number) => Math.round(n * 100) / 100;
  return { x: round(50 + RADIUS * Math.cos(angle)), y: round(50 + RADIUS * Math.sin(angle)) };
}

function Card({ item }: { item: OrbitIntegration }) {
  return (
    <div className="relative flex aspect-square w-full flex-col items-center justify-center gap-1.5 rounded-2xl border border-zinc-200/80 bg-white p-1.5 text-center shadow-lg shadow-zinc-900/5">
      {item.logo ? (
        <img src={item.logo} alt="" className={`size-9 object-contain ${item.soon ? "opacity-60 grayscale" : ""}`} />
      ) : (
        <span aria-hidden className={`grid size-9 place-items-center rounded-xl text-xs font-extrabold ${item.soon ? "bg-zinc-100 text-zinc-500" : "bg-orange-50 text-orange-700"}`}>
          {item.mark}
        </span>
      )}
      <span className="font-mono text-[9px] font-bold uppercase leading-tight tracking-wide text-zinc-600">{item.name}</span>
      {item.soon ? <span className="absolute -top-2 whitespace-nowrap rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[8px] font-extrabold uppercase tracking-wide text-amber-800">Em breve</span> : null}
    </div>
  );
}

/** Texto à esquerda e as integrações em órbita do logo; no celular viram uma grade. */
export function Integrations() {
  const { orbit } = INTEGRATIONS;
  return (
    <section id="integracoes" className={`overflow-hidden border-t border-zinc-200/80 bg-white ${SECTION}`}>
      <div className={`${CONTAINER} grid items-center gap-14 lg:grid-cols-2 lg:gap-10`}>
        <div className="text-center lg:text-left">
          <p className="inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-bk-alt px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-zinc-600">
            <i aria-hidden className="size-1.5 rounded-full bg-bk-accent" />
            {INTEGRATIONS.eyebrow}
          </p>
          <h2 className={`${H2} mt-6 text-balance text-zinc-950 lg:text-5xl`}>
            <Highlight text={INTEGRATIONS.title} />
          </h2>
          <p className="mx-auto mt-5 max-w-md leading-relaxed text-zinc-600 lg:mx-0">{INTEGRATIONS.text}</p>
          <p className="mt-8 text-xs font-extrabold uppercase tracking-wider text-zinc-500">{INTEGRATIONS.alsoTitle}</p>
          <ul className="mt-3 flex flex-wrap justify-center gap-2 lg:justify-start">
            {INTEGRATIONS.also.map((name) => (
              <li key={name} className="rounded-full border border-zinc-200/80 px-3 py-1.5 text-xs font-semibold text-zinc-700">
                {name}
              </li>
            ))}
          </ul>
        </div>

        <div className="relative mx-auto w-full min-w-0 max-w-[35rem] sm:aspect-square">
          <svg viewBox="0 0 100 100" aria-hidden className="absolute inset-0 hidden size-full text-orange-300 sm:block" fill="none" stroke="currentColor" strokeWidth="0.2" strokeDasharray="0.8 1">
            <circle cx="50" cy="50" r="19" />
            {orbit.map((item, i) => {
              const { x, y } = position(i, orbit.length);
              return <line key={item.name} x1="50" y1="50" x2={x} y2={y} />;
            })}
          </svg>
          <div className="mx-auto mb-8 grid size-32 place-items-center rounded-full border border-zinc-200/80 bg-white shadow-2xl shadow-orange-900/10 sm:absolute sm:left-1/2 sm:top-1/2 sm:mb-0 sm:size-[28%] sm:-translate-x-1/2 sm:-translate-y-1/2">
            <img src="/brasko/brasko-horizontal-principal.webp" alt="Brasko" className="w-[68%]" />
          </div>
          <ul className="grid grid-cols-3 gap-x-3 gap-y-4 sm:block">
            {orbit.map((item, i) => {
              const { x, y } = position(i, orbit.length);
              return (
                <li key={item.name} style={{ "--x": `${x}%`, "--y": `${y}%` } as CSSProperties} className="max-sm:last:col-start-2 sm:absolute sm:left-[var(--x)] sm:top-[var(--y)] sm:w-[18.5%] sm:-translate-x-1/2 sm:-translate-y-1/2">
                  <Card item={item} />
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <p className={`${CONTAINER} mt-12 text-center text-xs text-zinc-500`}>{INTEGRATIONS.note}</p>
    </section>
  );
}
