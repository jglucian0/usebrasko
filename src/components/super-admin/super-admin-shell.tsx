import Link from "next/link";
import type { ReactNode } from "react";

import { logoutSuperAdmin } from "@/actions/super-admin";
import { PlatformMark } from "@/components/admin/platform-mark";
import { cn } from "@/lib/utils";

const TABS = [
  { id: "lojas", label: "Lojas", href: "/super-admin" },
  { id: "saude", label: "Saúde", href: "/super-admin/saude" },
  { id: "consumo", label: "Consumo", href: "/super-admin/consumo" },
  { id: "whatsapp", label: "WhatsApp", href: "/super-admin/whatsapp" },
  { id: "marketing", label: "Mensagens", href: "/super-admin/marketing" },
  { id: "simulador", label: "Simulador", href: "/super-admin/simulador" },
  { id: "registro", label: "Registro", href: "/super-admin/registro" },
  { id: "seguranca", label: "Segurança", href: "/super-admin/seguranca" },
] as const;

export type SuperAdminTab = (typeof TABS)[number]["id"];

/** Cabeçalho do operador (logo, abas e sair) e a área de conteúdo. */
export function SuperAdminShell({ email, active, children }: { email: string; active: SuperAdminTab; children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-[#121417] text-slate-100">
      <header className="flex h-16 items-center justify-between border-b border-white/10 px-4 sm:px-8">
        <div className="flex items-center gap-3">
          <PlatformMark />
          <span className="hidden rounded-full bg-[#FF5A1F]/15 px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-widest text-[#FF5A1F] sm:inline">Operador</span>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <span className="hidden text-slate-400 sm:inline">{email}</span>
          <form action={logoutSuperAdmin}>
            <button type="submit" className="rounded-lg border border-white/10 px-3 py-1.5 font-semibold text-slate-200 hover:bg-white/10">
              Sair
            </button>
          </form>
        </div>
      </header>
      <nav aria-label="Áreas do operador" className="flex gap-1 overflow-x-auto border-b border-white/10 px-4 sm:px-8">
        {TABS.map((tab) => (
          <Link
            key={tab.id}
            href={tab.href}
            aria-current={tab.id === active ? "page" : undefined}
            className={cn(
              "border-b-2 px-3 py-3 text-sm font-semibold transition-colors",
              tab.id === active ? "border-[#FF5A1F] text-white" : "border-transparent text-slate-400 hover:text-white",
            )}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
      <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-8">{children}</main>
    </div>
  );
}
