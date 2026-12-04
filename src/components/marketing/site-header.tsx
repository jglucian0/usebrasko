/* eslint-disable @next/next/no-img-element */
"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { ArrowRight, ChevronDown, Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { CTA, MEGA_MENU, MEGA_MENU_FOOTER, NAV_LINKS } from "@/data/marketing-content";

import { ButtonLink, Icon } from "./ui";

const LINK = "whitespace-nowrap rounded-full px-2 py-2 text-[13px] xl:px-3 xl:text-sm font-semibold text-zinc-800 transition-colors hover:bg-white/60 hover:text-zinc-950";

export function SiteHeader({ loginUrl, specialistHref }: { loginUrl: string; specialistHref: string }) {
  const [mega, setMega] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const ref = useRef<HTMLElement>(null);
  const pathname = usePathname();

  const closeAll = () => {
    setMega(false);
    setDrawer(false);
  };

  useEffect(closeAll, [pathname]);

  useEffect(() => {
    if (!mega) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMega(false);
    const onPointer = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setMega(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [mega]);

  return (
    <header ref={ref} className="sticky top-0 z-40 px-3 pt-3 text-zinc-950">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 brasko-glass rounded-full pl-5 pr-2.5">
        <Link href="/" aria-label="Brasko, página inicial" className="shrink-0">
          <img src="/brasko/brasko-horizontal-principal.webp" alt="Brasko" className="h-6 w-auto" />
        </Link>
        <nav aria-label="Principal" className="hidden items-center lg:flex">
          <Link href={NAV_LINKS.home.href} className={LINK}>
            {NAV_LINKS.home.label}
          </Link>
          <button type="button" aria-expanded={mega} aria-controls="mega-menu" onClick={() => setMega((v) => !v)} className={`${LINK} inline-flex items-center gap-1`}>
            {NAV_LINKS.features.label}
            <ChevronDown aria-hidden className={`size-4 transition-transform ${mega ? "rotate-180" : ""}`} />
          </button>
          {NAV_LINKS.after.map((link) => (
            <Link key={link.href} href={link.href} className={LINK}>
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-1.5">
          <a href={loginUrl} rel="nofollow" className={`${LINK} hidden sm:inline-block`}>
            {CTA.login}
          </a>
          {/* Abaixo de 360 px não cabe: o botão fica no menu lateral. */}
          <ButtonLink href="/comecar" className="!min-h-11 whitespace-nowrap !rounded-full !px-4 max-[359px]:!hidden sm:!px-5">
            {CTA.start}
            <ArrowRight aria-hidden className="hidden size-4 sm:block" />
          </ButtonLink>
          <Dialog.Root open={drawer} onOpenChange={setDrawer}>
            <Dialog.Trigger aria-label="Abrir menu" className="grid size-11 shrink-0 place-items-center rounded-full border border-white/70 bg-white/50 lg:hidden">
              <Menu aria-hidden className="size-5" />
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 z-50 bg-zinc-950/40" />
              <Dialog.Content aria-describedby={undefined} className="brasko-portal fixed inset-y-0 right-0 z-50 flex w-[min(22rem,100%)] flex-col gap-1 overflow-y-auto bg-white p-5 text-zinc-950">
                <div className="mb-3 flex items-center justify-between">
                  <Dialog.Title className="text-lg font-semibold">Menu</Dialog.Title>
                  <Dialog.Close aria-label="Fechar menu" className="grid size-11 place-items-center rounded-lg border border-zinc-200">
                    <X aria-hidden className="size-5" />
                  </Dialog.Close>
                </div>
                <Link href={NAV_LINKS.home.href} onClick={closeAll} className="rounded-xl px-3 py-3 font-medium">
                  {NAV_LINKS.home.label}
                </Link>
                <details className="group">
                  <summary className="flex cursor-pointer list-none items-center justify-between rounded-xl px-3 py-3 font-medium">
                    {NAV_LINKS.features.label}
                    <ChevronDown aria-hidden className="size-4 transition-transform group-open:rotate-180" />
                  </summary>
                  <ul className="pl-2">
                    {MEGA_MENU.map((item) => (
                      <li key={item.title}>
                        <Link href={item.href} onClick={closeAll} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium">
                          <Icon name={item.icon} className="size-4 shrink-0 text-zinc-400" />
                          {item.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </details>
                {NAV_LINKS.after.map((link) => (
                  <Link key={link.href} href={link.href} onClick={closeAll} className="rounded-xl px-3 py-3 font-medium">
                    {link.label}
                  </Link>
                ))}
                <div className="mt-auto grid gap-2 pt-6">
                  <a href={loginUrl} rel="nofollow" className="inline-flex min-h-12 items-center justify-center rounded-xl border border-zinc-300 font-semibold">
                    {CTA.login}
                  </a>
                  <ButtonLink href="/comecar">{CTA.start}</ButtonLink>
                </div>
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
        </div>
      </div>
      {mega ? (
        <div id="mega-menu" className="brasko-in brasko-glass brasko-glass-dense absolute inset-x-0 top-full mx-auto mt-2 hidden max-h-[calc(100dvh-6rem)] max-w-5xl overflow-y-auto rounded-3xl p-4 text-zinc-950 lg:block">
          <ul className="grid grid-cols-3 gap-1">
            {MEGA_MENU.map((item) => (
              <li key={item.title}>
                <Link href={item.href} onClick={closeAll} className="flex h-full gap-3 rounded-xl p-3 hover:bg-white/80">
                  <Icon name={item.icon} className="mt-0.5 size-5 shrink-0 text-bk-accent" />
                  <span>
                    <span className="block text-sm font-bold">{item.title}</span>
                    <span className="block text-xs text-zinc-600">{item.text}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex items-center justify-between gap-4 border-t border-zinc-900/10 px-3 pt-4">
            <p className="text-sm text-zinc-600">{MEGA_MENU_FOOTER}</p>
            <ButtonLink href={specialistHref} variant="outline" className="!min-h-10 shrink-0">
              {CTA.specialist}
            </ButtonLink>
          </div>
        </div>
      ) : null}
    </header>
  );
}
