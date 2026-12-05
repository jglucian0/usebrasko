"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";

import { SHOWCASE, type ShowcaseId } from "@/data/marketing-content";
import { DEMO_CONVERSATIONS } from "@/data/marketing-demo";

import { CourierDemo } from "./courier-demo";
import { BrandScreen, FinanceScreen, KitchenScreen, LoyaltyScreen, Phone, SourcesScreen, TableQrScreen, TicketScreen, WaiterScreen, WhatsAppScreen } from "./screens";
import { TabList, tabPanelProps } from "./tabs";
import { CONTAINER, H2, Highlight, Icon } from "./ui";

const stack = (...screens: ReactNode[]) => (
  <div className="mx-auto w-full max-w-sm space-y-3">
    {screens.map((screen, i) => (
      <div key={i}>{screen}</div>
    ))}
  </div>
);

const MOCKUPS: Record<ShowcaseId, () => ReactNode> = {
  malu: () => (
    <Phone className="mx-auto w-full max-w-72">
      <WhatsAppScreen messages={DEMO_CONVERSATIONS.welcome} />
    </Phone>
  ),
  cardapio: () => stack(<BrandScreen />),
  pdv: () => stack(<KitchenScreen />, <TicketScreen />),
  salao: () => stack(<TableQrScreen />, <WaiterScreen />),
  entregador: () => <CourierDemo />,
  marketing: () => stack(<LoyaltyScreen />, <SourcesScreen />),
  gestao: () => stack(<FinanceScreen />),
};

/** Container carvão com as sete frentes do sistema; as abas ficam na base. */
export function Showcase() {
  const { tabs, defaultTab } = SHOWCASE;
  const [active, setActive] = useState(() => tabs.findIndex((tab) => tab.id === defaultTab));
  return (
    <section id="modulos" className="bg-white py-10 lg:py-16">
      <div className="mx-auto w-full max-w-7xl px-3 sm:px-6">
        <div className="brasko-dark rounded-[2rem] border border-zinc-800 px-4 py-12 sm:rounded-[2.5rem] sm:px-8 lg:px-12 lg:py-16">
          <div className={`${CONTAINER} !px-0 text-center`}>
            <h2 className={`${H2} mx-auto max-w-3xl text-balance`}>
              <Highlight text={SHOWCASE.title} />
            </h2>
            <p className="mx-auto mt-4 max-w-2xl leading-relaxed text-zinc-300 sm:text-lg">{SHOWCASE.text}</p>
            <ul aria-label="As sete entregas incluídas" className="mt-7 grid grid-cols-2 gap-2 text-left sm:flex sm:flex-wrap sm:justify-center [&>li:last-child]:col-span-2">
              {SHOWCASE.summary.map((item) => (
                <li key={item.label} className="flex items-center gap-2 rounded-2xl border border-zinc-800 bg-white/[0.04] px-3 py-2 text-xs font-bold leading-tight text-zinc-200 sm:rounded-full sm:px-4">
                  <Icon name={item.icon} className="size-4 shrink-0 text-orange-400" />
                  {item.label}
                </li>
              ))}
            </ul>
          </div>

          {tabs.map((item, index) => (
            <div key={item.id} {...tabPanelProps("frentes", index, active)} className="mt-12">
              <div className="brasko-in grid items-center gap-8 lg:grid-cols-2 lg:gap-12">
                <figure className="flex min-h-[26rem] min-w-0 flex-col justify-center rounded-3xl border border-zinc-800 bg-zinc-100 p-4 text-zinc-950 sm:p-8">
                  {MOCKUPS[item.id]()}
                  <figcaption className="mt-4 text-center text-[11px] text-zinc-500">Tela com dados fictícios</figcaption>
                </figure>
                <div className="min-w-0">
                  <h3 className="text-balance text-2xl font-extrabold tracking-tight sm:text-3xl">{item.title}</h3>
                  <p className="mt-2 text-zinc-300">{item.text}</p>
                  <ul className="mt-6 grid gap-3 sm:grid-cols-2">
                    {item.benefits.map((benefit) => (
                      <li key={benefit.title} className="rounded-2xl border border-zinc-800 bg-white/[0.04] p-4">
                        <h4 className="text-sm font-extrabold">{benefit.title}</h4>
                        <p className="mt-1.5 text-[13px] leading-snug text-zinc-400">{benefit.text}</p>
                      </li>
                    ))}
                  </ul>
                  <Link href={item.href} className="mt-6 inline-flex min-h-11 items-center gap-2 text-sm font-extrabold text-orange-400 underline underline-offset-4">
                    Saiba mais sobre {item.tab}
                    <ArrowRight aria-hidden className="size-4" />
                  </Link>
                </div>
              </div>
            </div>
          ))}

          <TabList
            base="frentes"
            label="Frentes da plataforma"
            count={tabs.length}
            active={active}
            onSelect={setActive}
            className="mt-10 grid grid-cols-2 gap-2 border-t border-zinc-800 pt-8 [&>button:last-child]:col-span-2 sm:flex sm:flex-wrap sm:justify-center"
            tabClassName={(selected) => `min-h-11 rounded-2xl px-3 py-1.5 text-xs leading-tight sm:rounded-full sm:px-4 sm:text-[13px] font-extrabold transition-colors border ${selected ? "border-bk-accent bg-bk-accent text-white shadow-lg" : "border-zinc-800 text-zinc-300 hover:border-zinc-600"}`}
          >
            {(i) => tabs[i].tab}
          </TabList>
        </div>
      </div>
    </section>
  );
}
