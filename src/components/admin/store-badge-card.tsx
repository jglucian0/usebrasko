import type { ReactNode } from "react";

import { buildStoreBadge } from "@/core/admin/store-badge";
import { SafeImage } from "@/components/ui/safe-image";
import { cn } from "@/lib/utils";

/** Card da loja conectada, no topo da sidebar: inicial colorida, nome e se está aberta. Só apresenta o que já está carregado. */
export function StoreBadgeCard({
  name,
  color,
  logoUrl,
  isOpen,
  wrapAvatar,
}: {
  name?: string | null;
  color?: string | null;
  logoUrl?: string | null;
  isOpen?: boolean | null;
  /** Permite envolver o avatar (ex.: botão de trocar a logo para o proprietário). */
  wrapAvatar?: (avatar: ReactNode) => ReactNode;
}) {
  const badge = buildStoreBadge({ name, color, logoUrl, isOpen });
  /* A inicial colorida é também o plano B: se a logo não carregar, nunca aparece imagem quebrada. */
  const initial = (
    <span
      aria-hidden
      data-testid="store-badge-initial"
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sm font-extrabold text-white"
      style={{ backgroundColor: badge.color }}
    >
      {badge.initial}
    </span>
  );
  const avatar = badge.logoUrl ? (
    <SafeImage src={badge.logoUrl} alt="" width={36} height={36} className="h-9 w-9 rounded-lg bg-white object-contain" fallback={initial} />
  ) : (
    initial
  );
  return (
    <div
      data-testid="store-badge"
      className="mx-3 mt-3 flex items-center gap-3 rounded-xl border border-white/10 bg-[#1A1D22] px-3 py-2.5"
    >
      {wrapAvatar ? wrapAvatar(avatar) : avatar}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-white">{badge.name}</p>
        {badge.statusLabel ? (
          <p className="flex items-center gap-1.5 text-xs text-slate-400">
            <span
              aria-hidden
              className={cn("h-2 w-2 rounded-full", badge.statusLabel === "Aberta" ? "bg-emerald-500" : "bg-red-500")}
            />
            {badge.statusLabel}
          </p>
        ) : (
          <p className="text-xs text-slate-500">Conectada</p>
        )}
      </div>
    </div>
  );
}
