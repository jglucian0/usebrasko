/* eslint-disable @next/next/no-img-element */
import { cn } from "@/lib/utils";

export type StoreLogoData = { name: string; logoUrl: string | null; flagship: boolean; /** Marca da plataforma (Brasko), nas telas da equipe de loja sem plano de marca própria. */ platform?: boolean };

/**
 * Logo da loja sobre fundo escuro (cabeçalhos do site, cardápios rápido e de mesa). A loja de marca própria usa o
 * arquivo branco do projeto; as demais usam a logo cadastrada (numa placa clara, que serve a qualquer cor) ou, sem
 * logo, o nome em texto.
 */
export function StoreLogo({ store, className }: { store: StoreLogoData; className?: string }) {
  if (store.flagship) {
    return <img src="/logo_passaporteburguer_nav.min.webp" alt={store.name} className={cn("h-10 w-auto object-contain", className)} />;
  }
  if (store.logoUrl) {
    return (
      <span className="inline-flex items-center rounded-lg bg-white px-2 py-1">
        <img src={store.logoUrl} alt={store.name} className={cn("h-8 w-auto max-w-[9rem] object-contain", className)} />
      </span>
    );
  }
  return <span className="max-w-[14rem] truncate text-lg font-extrabold uppercase tracking-wide text-white">{store.name}</span>;
}

/** Ícone quadrado da loja nas telas de entrada dos apps (entregador/garçom): o do projeto na marca própria, a logo ou a inicial nas demais. */
export function StoreAppIcon({ store, defaultSrc }: { store: StoreLogoData; defaultSrc: string }) {
  const box = "h-[88px] w-[88px] rounded-2xl";
  if (store.platform) return <img src="/brasko/app-192.png" alt={store.name} width={88} height={88} className={box} />;
  if (store.flagship) return <img src={defaultSrc} alt={store.name} width={88} height={88} className={box} />;
  if (store.logoUrl) return <img src={store.logoUrl} alt={store.name} width={88} height={88} className={cn(box, "bg-white object-contain p-2")} />;
  return (
    <span aria-label={store.name} className={cn(box, "flex items-center justify-center bg-white/10 text-4xl font-extrabold text-white")}>
      {store.name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}
