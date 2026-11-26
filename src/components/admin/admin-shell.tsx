"use client";

import {
  Bike,
  ExternalLink,
  AlertTriangle,
  Award,
  LayoutGrid,
  MapPinned,
  Users,
  LogOut,
  Megaphone,
  Menu,
  Plane,
  Settings,
  ShoppingBag,
  Ticket,
  UtensilsCrossed,
  Package,
  Wallet,
  X,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { logoutAdmin } from "@/actions/auth";
import type { AdminRole } from "@/core/schemas/common";
import { cn } from "@/lib/utils";

import { useAdminPolling } from "./admin-polling";
import { StoreStatusSwitch } from "./store-status-switch";

type NavItem = {
  id: string;
  href: string;
  label: string;
  icon: typeof ShoppingBag;
  ownerOnly?: boolean;
  /** Mostra o contador de pedidos novos. */
  badge?: "newOrders";
};

const SECTIONS: readonly { title: string; items: readonly NavItem[] }[] = [
  {
    title: "Operação",
    items: [
      { id: "pedidos", href: "/admin/pedidos", label: "Pedidos", icon: ShoppingBag, badge: "newOrders" },
      { id: "mesas", href: "/admin/mesas", label: "Mesas", icon: LayoutGrid },
      { id: "cardapio", href: "/admin/cardapio", label: "Cardápio", icon: UtensilsCrossed },
      { id: "despacho", href: "/admin/despacho", label: "Despacho", icon: Bike },
    ],
  },
  {
    title: "Crescimento",
    items: [
      { id: "marketing", href: "/admin/marketing", label: "Marketing", icon: Megaphone, ownerOnly: true },
      { id: "milhas", href: "/admin/milhas", label: "Milhas", icon: Plane, ownerOnly: true },
      { id: "cupons", href: "/admin/cupons", label: "Cupons", icon: Ticket, ownerOnly: true },
    ],
  },
  {
    title: "Gestão",
    items: [
      { id: "financeiro", href: "/admin/financeiro", label: "Financeiro", icon: Wallet, ownerOnly: true },
      { id: "garcons", href: "/admin/garcons", label: "Garçons", icon: Award, ownerOnly: true },
      { id: "estoque", href: "/admin/estoque", label: "Estoque", icon: Package, ownerOnly: true },
      { id: "clientes", href: "/admin/clientes", label: "Clientes", icon: Users, ownerOnly: true },
      { id: "entregas", href: "/admin/entregas", label: "Áreas e Frete", icon: MapPinned, ownerOnly: true },
      { id: "falhas", href: "/admin/falhas", label: "Falhas", icon: AlertTriangle, ownerOnly: true },
      { id: "config", href: "/admin/config", label: "Configurações", icon: Settings, ownerOnly: true },
    ],
  },
];

const NEW_ORDERS_POLL_MS = 20_000;

/** Qual item do menu corresponde à tela atual (Cupons e Cardápio dividem a rota /admin/cardapio). */
function activeNavId(pathname: string): string | null {
  const match = SECTIONS.flatMap((s) => s.items).find((item) => pathname.startsWith(item.href.split("?")[0]));
  return match?.id ?? null;
}

function pageTitle(pathname: string): { section: string; title: string } {
  if (pathname.startsWith("/admin/cardapio/gerenciar")) return { section: "Operação", title: "Gerenciar cardápio" };
  const id = activeNavId(pathname);
  for (const section of SECTIONS) {
    const item = section.items.find((i) => i.id === id);
    if (item) return { section: section.title, title: item.label };
  }
  return { section: "Painel", title: "Admin" };
}

/** Contador de pedidos novos (status Recebido) para o menu; falhas ficam silenciosas. */
function useNewOrdersCount(): number {
  const [count, setCount] = useState(0);
  const stoppedRef = useRef(false);
  const tick = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/orders/ping", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { newOrders?: number };
      if (!stoppedRef.current) setCount(data.newOrders ?? 0);
    } catch {
      /* o contador é complementar */
    }
  }, []);
  useEffect(() => {
    stoppedRef.current = false;
    void tick();
    return () => {
      stoppedRef.current = true;
    };
  }, [tick]);
  /* Só com a aba visível; loja fechada e operador parado por 15 min: dorme até haver atividade. */
  useAdminPolling(tick, NEW_ORDERS_POLL_MS);
  return count;
}

function SidebarNav({ role, onNavigate }: { role: AdminRole; onNavigate: () => void }) {
  const pathname = usePathname();
  const active = activeNavId(pathname);
  const newOrders = useNewOrdersCount();

  return (
    <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-4" aria-label="Menu do painel">
      {SECTIONS.map((section) => {
        const items = section.items.filter((item) => !item.ownerOnly || role === "OWNER");
        if (items.length === 0) return null;
        return (
          <div key={section.title}>
            <p className="px-3 pb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">{section.title}</p>
            <ul className="space-y-1">
              {items.map(({ id, href, label, icon: Icon, badge }) => {
                const isActive = active === id;
                const count = badge === "newOrders" ? newOrders : 0;
                return (
                  <li key={id}>
                    <Link
                      href={href}
                      onClick={onNavigate}
                      aria-current={isActive ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold transition",
                        isActive ? "bg-[#F59E0B] text-[#0B131E]" : "text-slate-300 hover:bg-white/10 hover:text-white",
                      )}
                    >
                      <Icon className="h-[18px] w-[18px] shrink-0" />
                      <span className="flex-1">{label}</span>
                      {count > 0 ? (
                        <span
                          className={cn(
                            "min-w-5 rounded-full px-1.5 py-0.5 text-center text-[11px] font-bold leading-none",
                            isActive ? "bg-[#0B131E] text-[#F59E0B]" : "bg-[#F59E0B] text-[#0B131E]",
                          )}
                          aria-label={`${count} pedidos novos`}
                        >
                          {count > 99 ? "99+" : count}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

function SidebarContent({ userName, role, onNavigate }: { userName: string; role: AdminRole; onNavigate: () => void }) {
  return (
    <div className="admin-navy flex h-full flex-col bg-[#0B131E] text-white">
      <div className="flex h-16 shrink-0 items-center border-b border-white/10 px-5">
        <Link href="/admin/pedidos" onClick={onNavigate} aria-label="Passaporte Burguer — painel">
          <Image
            src="/logo_passaporteburguer_nav.webp"
            alt="Passaporte Burguer"
            width={126}
            height={34}
            priority
            className="h-8 w-auto"
          />
        </Link>
      </div>

      <Suspense fallback={<div className="flex-1" />}>
        <SidebarNav role={role} onNavigate={onNavigate} />
      </Suspense>

      <div className="shrink-0 border-t border-white/10 p-3">
        <div className="flex items-center gap-3 rounded-lg px-2 py-2">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-sm font-bold uppercase">
            {userName.trim().charAt(0) || "A"}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{userName}</p>
            <p className="text-xs text-slate-400">{role === "OWNER" ? "Proprietário" : "Cozinha"}</p>
          </div>
          <form action={logoutAdmin}>
            <button
              type="submit"
              aria-label="Sair"
              title="Sair"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

function TopbarTitle() {
  const pathname = usePathname();
  const { section, title } = pageTitle(pathname);
  return (
    <div className="min-w-0">
      <p className="hidden text-xs font-semibold uppercase tracking-wider text-slate-400 sm:block">{section}</p>
      <h1 className="truncate text-base font-bold leading-tight text-slate-900 sm:text-lg">{title}</h1>
    </div>
  );
}

export function AdminShell({
  userName,
  role,
  children,
  fitViewport = false,
}: {
  userName: string;
  role: AdminRole;
  children: ReactNode;
  /** Trava o conteúdo na altura útil da tela (desktop); a rolagem passa a ser interna. */
  fitViewport?: boolean;
}) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Fecha o menu ao trocar de tela no celular.
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  return (
    <div className="admin-light min-h-dvh bg-[#F8FAFC] text-slate-900">
      {/* Sidebar fixa (desktop) */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 lg:block">
        <SidebarContent userName={userName} role={role} onNavigate={() => undefined} />
      </aside>

      {/* Drawer (celular/tablet) */}
      {drawerOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Fechar menu"
            className="absolute inset-0 bg-black/50"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 w-64 max-w-[85vw] shadow-2xl">
            <SidebarContent userName={userName} role={role} onNavigate={() => setDrawerOpen(false)} />
            <button
              type="button"
              aria-label="Fechar menu"
              onClick={() => setDrawerOpen(false)}
              className="absolute right-2 top-3 inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </aside>
        </div>
      ) : null}

      <div className="lg:pl-60">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-200/80 bg-white px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              aria-label="Abrir menu"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Suspense fallback={<div className="h-6 w-28 animate-pulse rounded bg-slate-200" aria-hidden />}>
              <TopbarTitle />
            </Suspense>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <StoreStatusSwitch />
            <Link
              href="/cardapio"
              target="_blank"
              rel="noopener noreferrer"
              title="Abrir o cardápio público em nova aba"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ExternalLink className="h-4 w-4" />
              <span className="hidden xl:inline">Ver cardápio</span>
            </Link>
          </div>
        </header>

        <main
          className={cn(
            "mx-auto w-full px-4 py-6 sm:px-6 lg:px-8",
            fitViewport
              ? "flex max-w-[1600px] flex-col lg:h-[calc(100dvh-4rem)] lg:overflow-hidden lg:py-3"
              : "max-w-7xl",
          )}
        >
          {children}
        </main>
      </div>
    </div>
  );
}
