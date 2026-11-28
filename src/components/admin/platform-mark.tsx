/* eslint-disable @next/next/no-img-element */
import { PLATFORM_BRAND } from "@/core/brand/store-brand";
import { cn } from "@/lib/utils";

/** Logo da plataforma (branca e laranja, para fundo escuro: o menu lateral e a placa navy do login). */
export function PlatformMark({ className }: { className?: string }) {
  return (
    <img
      src="/brasko-white-and-orange.webp"
      alt={`${PLATFORM_BRAND.name} — ${PLATFORM_BRAND.slogan}`}
      className={cn("h-7 w-auto", className)}
    />
  );
}
