/* eslint-disable @next/next/no-img-element */
"use client";

import { useState } from "react";

import { MALU } from "@/data/marketing-content";
import { DEMO_CONVERSATIONS, MALU_IMAGE } from "@/data/marketing-demo";

import { Phone, WhatsAppScreen } from "./screens";
import { TabList, tabPanelProps } from "./tabs";
import { CONTAINER, H2, Highlight, Icon, SECTION } from "./ui";

/** A seção da Malu: simulador com cinco ações reais da conversa e as capacidades dela. */
export function MaluSection() {
  const [active, setActive] = useState(0);
  return (
    <section id="malu" className={`border-y border-zinc-200/80 bg-bk-alt ${SECTION}`}>
      <div className={CONTAINER}>
        <div className="grid items-center gap-10 lg:grid-cols-[1.15fr_0.85fr]">
          <div className="text-center lg:text-left">
            <p className="inline-block rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-emerald-800">{MALU.eyebrow}</p>
            <h2 className={`${H2} mt-5 text-balance text-zinc-950 lg:text-5xl`}>
              <Highlight text={MALU.title} />
            </h2>
            <p className="mx-auto mt-5 max-w-xl leading-relaxed text-zinc-600 sm:text-lg lg:mx-0">{MALU.text}</p>
          </div>
          {/* A ilustração é cortada no tronco: encosta na base do cartão. */}
          <div className="relative mx-auto flex h-[22rem] w-full max-w-sm items-end justify-center overflow-hidden rounded-[2rem] bg-gradient-to-b from-orange-100 to-orange-200 sm:h-[28rem]">
            <img src={MALU_IMAGE.src} alt={MALU_IMAGE.alt} width={MALU_IMAGE.width} height={MALU_IMAGE.height} loading="lazy" className="h-[94%] w-auto max-w-none" />
            <p className="absolute bottom-4 left-4 flex items-center gap-2 rounded-full bg-white/90 px-3.5 py-2 text-xs font-extrabold text-zinc-950 shadow-lg backdrop-blur">
              <i aria-hidden className="size-2 rounded-full bg-emerald-500" /> Malu • online
            </p>
          </div>
        </div>

        <div className="mt-14 grid items-start gap-10 lg:grid-cols-2">
          <div className="min-w-0 rounded-3xl border border-zinc-200/80 bg-white p-4 sm:p-6">
            <TabList
              base="malu"
              label="Ações da Malu"
              count={MALU.actions.length}
              active={active}
              onSelect={setActive}
              className="flex flex-wrap justify-center gap-2"
              tabClassName={(selected) => `min-h-11 rounded-full border px-4 text-[13px] font-extrabold transition-colors ${selected ? "border-bk-dark bg-bk-dark text-white" : "border-zinc-200 text-zinc-600 hover:border-zinc-400"}`}
            >
              {(i) => MALU.actions[i].title}
            </TabList>
            {MALU.actions.map((action, index) => (
              <div key={action.id} {...tabPanelProps("malu", index, active)} className="mt-5">
                <p className="mx-auto min-h-16 max-w-md text-center text-sm leading-relaxed text-zinc-600">{action.text}</p>
                <Phone className="mx-auto mt-4 w-full max-w-80">
                  <WhatsAppScreen messages={DEMO_CONVERSATIONS[action.id]} className="min-h-[27rem]" />
                </Phone>
              </div>
            ))}
            <p className="mt-4 text-center text-[11px] text-zinc-500">Conversa com dados fictícios, montada com os textos do sistema.</p>
          </div>

          <ul className="grid gap-4 sm:grid-cols-2">
            {MALU.capabilities.map((item) => (
              <li key={item.title} className="rounded-2xl border border-zinc-200/80 bg-white p-6">
                <span className="grid size-11 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
                  <Icon name={item.icon} />
                </span>
                <h3 className="mt-4 font-extrabold text-zinc-950">{item.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-zinc-600">{item.text}</p>
              </li>
            ))}
          </ul>
        </div>
        <p className="mx-auto mt-10 max-w-3xl text-center text-xs leading-relaxed text-zinc-500">{MALU.note}</p>
      </div>
    </section>
  );
}
