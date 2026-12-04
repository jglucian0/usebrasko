/* eslint-disable @next/next/no-img-element */
import { Bell, Check } from "lucide-react";

import { MALU_FACE } from "@/data/marketing-demo";
import { JOURNEY_SECTION } from "@/data/marketing-journey";

import { CONTAINER, Icon, SECTION, SectionHeading } from "./ui";

/** Os quatro momentos do pedido, cada um com o aviso que a loja vê. */
export function Journey() {
  return (
    <section id="jornada" className={`bg-white ${SECTION}`}>
      <div className={CONTAINER}>
        <SectionHeading title={JOURNEY_SECTION.title} text={JOURNEY_SECTION.text} />
        <ol className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {JOURNEY_SECTION.stages.map((stage, i) => (
            <li key={stage.title} className="flex flex-col rounded-3xl border border-zinc-200/80 bg-white p-6">
              <p className="flex items-center justify-between">
                <span className="font-mono text-2xl font-extrabold text-bk-accent">0{i + 1}</span>
                {/* O atendimento é a Malu: o rosto dela no lugar do ícone. */}
                {stage.icon === "whatsapp" ? (
                  <img src={MALU_FACE} alt="Malu" className="size-11 rounded-full object-cover" />
                ) : (
                  <span className="grid size-11 place-items-center rounded-xl bg-orange-50 text-bk-accent">
                    <Icon name={stage.icon} />
                  </span>
                )}
              </p>
              <h3 className="mt-5 text-lg font-extrabold text-zinc-950">{stage.title}</h3>
              <p className="mt-1 text-sm text-zinc-600">{stage.text}</p>
              <ul className="mt-4 space-y-2 text-[13px] font-semibold text-zinc-800">
                {stage.points.map((point) => (
                  <li key={point} className="flex gap-2">
                    <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-emerald-500" strokeWidth={3} />
                    {point}
                  </li>
                ))}
              </ul>
              <div className="mt-auto pt-6">
                <div className="flex items-start gap-2.5 rounded-2xl bg-bk-alt p-3">
                  <Bell aria-hidden className="mt-0.5 size-4 shrink-0 text-bk-accent" />
                  <p className="min-w-0 text-xs leading-snug">
                    <span className="block font-extrabold text-zinc-950">{stage.event.label}</span>
                    <span className="text-zinc-500">{stage.event.detail}</span>
                  </p>
                </div>
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-5 text-center text-xs text-zinc-500">{JOURNEY_SECTION.note}</p>
      </div>
    </section>
  );
}
