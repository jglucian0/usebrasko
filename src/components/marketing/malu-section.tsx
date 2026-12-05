"use client";

import { MessageCircle } from "lucide-react";
import { useState } from "react";

import { MALU } from "@/data/marketing-content";
import { DEMO_CONVERSATIONS } from "@/data/marketing-demo";

import { Phone, WhatsAppScreen } from "./screens";
import { TabList, tabPanelProps } from "./tabs";
import { CONTAINER, H2, Highlight, Icon, SECTION } from "./ui";

/** Cartão editorial da Malu: estado e as regras de tempo do próprio sistema. */
function MaluCard() {
  const { card } = MALU;
  return (
    <div className="brasko-dark rounded-3xl border border-zinc-800 p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="flex items-center gap-3">
          <span aria-hidden className="grid size-12 place-items-center rounded-2xl bg-bk-accent">
            <MessageCircle className="size-6" />
          </span>
          <span className="text-lg font-extrabold">{card.name}</span>
        </span>
        <span className="flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1.5 text-xs font-extrabold text-emerald-300">
          <i aria-hidden className="size-2 rounded-full bg-emerald-400" />
          {card.status}
        </span>
      </div>
      <p className="mt-4 text-sm text-zinc-400">{card.role}</p>
      <ul className="mt-6 grid grid-cols-3 gap-2">
        {card.indicators.map((item) => (
          <li key={item.label} className="rounded-2xl border border-zinc-800 bg-white/[0.04] p-3 sm:p-4">
            <p className="text-base font-extrabold text-orange-400 sm:text-xl">{item.value}</p>
            <p className="mt-1 text-[11px] leading-snug text-zinc-400">{item.label}</p>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs leading-relaxed text-zinc-400">{card.panelNote}</p>
    </div>
  );
}

/** A seção da Malu: simulador com os cinco gatilhos e as capacidades dela. */
export function MaluSection() {
  const [active, setActive] = useState(0);
  return (
    <section id="malu" className={`border-t border-zinc-200/80 bg-white ${SECTION}`}>
      <div className={CONTAINER}>
        <div className="grid items-center gap-10 lg:grid-cols-[1.15fr_0.85fr]">
          <div className="text-center lg:text-left">
            <p className="inline-block rounded-full border border-orange-200 bg-orange-50 px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-orange-800">{MALU.eyebrow}</p>
            <h2 className={`${H2} mt-5 text-balance text-zinc-950 lg:text-5xl`}>
              <Highlight text={MALU.title} />
            </h2>
            <p className="mx-auto mt-5 max-w-xl leading-relaxed text-zinc-600 sm:text-lg lg:mx-0">{MALU.text}</p>
          </div>
          <MaluCard />
        </div>

        <h3 className="mt-14 text-center text-xl font-extrabold text-zinc-950">{MALU.actionsTitle}</h3>
        <div className="mt-6 min-w-0 rounded-3xl border border-zinc-200/80 bg-bk-alt p-4 sm:p-6">
          <TabList
            base="malu"
            label="Gatilhos da Malu"
            count={MALU.actions.length}
            active={active}
            onSelect={setActive}
            className="flex flex-wrap justify-center gap-2"
            tabClassName={(selected) => `min-h-11 rounded-full border px-4 text-[13px] font-extrabold transition-colors ${selected ? "border-bk-accent bg-bk-accent text-white" : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400"}`}
          >
            {(i) => MALU.actions[i].trigger}
          </TabList>
          {MALU.actions.map((action, index) => (
            <div key={action.id} {...tabPanelProps("malu", index, active)} className="mt-6">
              <div className="grid items-center gap-8 lg:grid-cols-2">
                <div className="text-center lg:pl-6 lg:text-left">
                  <p aria-hidden className="font-mono text-2xl font-extrabold text-bk-accent">0{index + 1}</p>
                  <h4 className="mt-2 text-2xl font-extrabold tracking-tight text-zinc-950">{action.title}</h4>
                  <p className="mx-auto mt-3 max-w-md leading-relaxed text-zinc-600 lg:mx-0">{action.text}</p>
                </div>
                <Phone className="mx-auto w-full max-w-80">
                  <WhatsAppScreen messages={DEMO_CONVERSATIONS[action.id]} className="min-h-[24rem]" />
                </Phone>
              </div>
            </div>
          ))}
          <p className="mt-4 text-center text-[11px] text-zinc-500">Conversa com dados fictícios, montada com os textos do sistema.</p>
        </div>

        <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {MALU.capabilities.map((item) => (
            <li key={item.title} className="rounded-2xl border border-zinc-200/80 bg-white p-6">
              <span className="grid size-11 place-items-center rounded-xl bg-orange-50 text-bk-accent">
                <Icon name={item.icon} />
              </span>
              <h3 className="mt-4 font-extrabold text-zinc-950">{item.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-600">{item.text}</p>
            </li>
          ))}
        </ul>
        <div className="mt-5 rounded-2xl border border-l-4 border-zinc-200/80 border-l-bk-accent bg-bk-alt p-6">
          <h3 className="font-extrabold text-zinc-950">{MALU.transparency.title}</h3>
          <p className="mt-1.5 text-sm leading-relaxed text-zinc-600">{MALU.transparency.text}</p>
        </div>
        <p className="mx-auto mt-8 max-w-3xl text-center text-xs leading-relaxed text-zinc-500">{MALU.note}</p>
      </div>
    </section>
  );
}
