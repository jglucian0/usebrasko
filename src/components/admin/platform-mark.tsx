/* eslint-disable @next/next/no-img-element */
import { PLATFORM_BRAND } from "@/core/brand/store-brand";
import { cn } from "@/lib/utils";

/** Logo da plataforma (versão negativa: branco e brasa, para fundo escuro: o menu lateral e a placa navy do login). */
export function PlatformMark({ className }: { className?: string }) {
  return (
    <img
      src="/brasko/brasko-horizontal-negativo.webp"
      alt={`${PLATFORM_BRAND.name} — ${PLATFORM_BRAND.slogan}`}
      width={2400}
      height={487}
      className={cn("h-7 w-auto", className)}
    />
  );
}
