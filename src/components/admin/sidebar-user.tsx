"use client";

import { LogOut } from "lucide-react";
import Link from "next/link";

import { initialOf } from "@/core/admin/avatar";
import { roleLabel } from "@/core/admin/profile";
import type { AdminRole } from "@/core/schemas/common";
import { SafeImage } from "@/components/ui/safe-image";
import { cn } from "@/lib/utils";

/**
 * Rodapé da sidebar: o perfil (foto ou inicial, nome e cargo) é um LINK para /admin/perfil e o "Sair" é um botão
 * IRMÃO, nunca dentro do link: tocar no perfil jamais desloga e tocar em Sair jamais abre o perfil.
 */
export function SidebarUser({
  name,
  role,
  avatarUrl,
  active,
  onNavigate,
  onLogout,
  loggingOut = false,
}: {
  name: string;
  role: AdminRole;
  avatarUrl?: string | null;
  /** Está em /admin/perfil: o item fica destacado. */
  active: boolean;
  /** Chamado ao tocar no perfil (no celular, fecha a gaveta do menu). */
  onNavigate: () => void;
  onLogout: () => void;
  loggingOut?: boolean;
}) {
  const initial = (
    <span aria-hidden data-testid="sidebar-user-initial" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-sm font-bold uppercase text-white">
      {initialOf(name, "A")}
    </span>
  );

  return (
    <div data-testid="sidebar-user" className="shrink-0 border-t border-white/10 p-3">
      <div className="flex items-center gap-1">
        <Link
          href="/admin/perfil"
          onClick={onNavigate}
          title="Meu perfil"
          aria-current={active ? "page" : undefined}
          className={cn(
            "flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1.5 text-white transition-colors hover:bg-[#1A1D22] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5A1F]",
            active && "bg-[#1A1D22] ring-1 ring-white/10",
          )}
        >
          {avatarUrl ? (
            <SafeImage src={avatarUrl} alt="" width={36} height={36} className="h-9 w-9 shrink-0 rounded-full object-cover" fallback={initial} />
          ) : (
            initial
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">{name}</span>
            <span className="block truncate text-xs text-slate-400">{roleLabel(role)}</span>
          </span>
        </Link>
        <button
          type="button"
          onClick={onLogout}
          disabled={loggingOut}
          aria-label="Sair da conta"
          title="Sair"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-red-500/10 hover:text-red-400 disabled:opacity-60"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
