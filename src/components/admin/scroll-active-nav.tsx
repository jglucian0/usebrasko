"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Barra de abas rolável: ao abrir, centraliza a aba ativa (marcada com aria-current) para que ela
 * nunca fique escondida na ponta da rolagem horizontal, principalmente no celular.
 */
export function ScrollActiveNav({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const nav = ref.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !active) return;
    const left = active.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2;
    nav.scrollTo({ left: Math.max(0, left) });
  }, []);

  return (
    <nav ref={ref} aria-label={label} className={className}>
      {children}
    </nav>
  );
}
