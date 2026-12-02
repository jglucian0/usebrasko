"use client";

import { BookUser, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import type { CSSProperties } from "react";

import type { PublicTenant } from "@/actions/storefront";
import { StoreLogo } from "./store-logo";
import type { StoreStatus } from "@/core/store/opening-hours";
import { lightSurface } from "@/lib/color-utils";
import { cn } from "@/lib/utils";
import { scrollToElement } from "@/lib/smooth-scroll";

import { useCart } from "./cart-provider";
import { useCustomerFirstName } from "./use-customer";

const LINKS = [
  { href: "/#cardapio", label: "Cardápio", ready: true },
  { href: "/milhas", label: "Milhas", ready: true },
] as const;

export function Header({ tenant, store }: { tenant: PublicTenant; store: StoreStatus }) {
  const { count, hydrated, openCart } = useCart();
  const pathname = usePathname();
  const firstName = useCustomerFirstName();
  /* Mesma regra do hero: loja com fundo claro ganha o cabeçalho claro; a de marca própria nunca muda. */
  const surface = tenant.brand?.flagship ? null : lightSurface(tenant.surfaceColor, tenant.primaryColor);
  const light = surface !== null;
  const textLink = light ? "text-[color:var(--surface-ink)] hover:text-[color:var(--surface-accent)]" : "text-white hover:text-gold";

  /* Já na home: rola direto até o cardápio, sem nova navegação ao servidor. */
  function onNavClick(event: React.MouseEvent, href: string) {
    if (pathname !== "/" || !href.startsWith("/#")) return;
    const target = document.getElementById(href.slice(2));
    if (!target) return;
    event.preventDefault();
    scrollToElement(target);
    window.history.replaceState(null, "", href);
  }

  return (
    <header
      data-surface={light ? "light" : undefined}
      style={surface?.vars as CSSProperties | undefined}
      className={cn("relative z-50 h-20 border-b md:sticky md:top-0", light ? "border-stone-200/70 bg-[color:var(--surface-bg)]" : "border-white/10 bg-[#071329]")}
    >
      <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-4 px-4">
        {/* Marca */}
        <Link href="/" className="flex min-w-0 items-center gap-3">
          <StoreLogo store={{ name: tenant.name, logoUrl: tenant.logoUrl, flagship: tenant.brand.flagship }} className="h-12" onLight={light} />
        </Link>

        {/* Navegação */}
        <nav className="hidden items-center gap-8 md:flex">
          {LINKS.filter((link) => tenant.brand.flagship || link.href !== "/milhas").map(({ href, label, ready }) =>
            ready ? (
              <Link
                key={label}
                href={href}
                onClick={(e) => onNavClick(e, href)}
                className={cn("text-sm font-medium transition", textLink)}
              >
                {label}
              </Link>
            ) : (
              <span
                key={label}
                title="Em breve"
                className={cn("cursor-default text-sm font-medium", light ? "text-stone-400" : "text-white/40")}
              >
                {label}
                <span className="ml-1 text-[10px] uppercase tracking-wide">em breve</span>
              </span>
            ),
          )}
        </nav>

        {/* Ações */}
        <div className="flex items-center gap-2 sm:gap-3">
          <span
            className={cn(
              "inline-block rounded-full px-2.5 py-1 text-xs font-semibold md:hidden lg:inline-block",
              light
                ? store.isOpen
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-red-100 text-red-800"
                : store.isOpen
                  ? "bg-emerald-500/15 text-emerald-300"
                  : "bg-red-500/15 text-red-300",
            )}
          >
            {store.isOpen ? "Aberto" : "Fechado"}
          </span>

          <Link
            href="/meus-pedidos"
            className={cn(
              "hidden rounded-lg border px-4 py-2 text-sm font-medium transition md:block",
              light ? "border-[color:var(--surface-ink)] text-[color:var(--surface-ink)] hover:bg-black/5" : "border-white/80 text-white hover:bg-white/10",
            )}
          >
            {firstName ? (
              <span className="flex items-center gap-2">
                <BookUser className={cn("h-4 w-4", light ? "text-[color:var(--surface-accent)]" : "text-gold")} strokeWidth={1.75} />
                Olá, {firstName}
              </span>
            ) : (
              "Fazer Login"
            )}
          </Link>

          <button
            type="button"
            onClick={openCart}
            aria-label={`Abrir carrinho${hydrated && count > 0 ? ` com ${count} item(ns)` : ""}`}
            className={cn(
              "relative hidden h-11 w-11 items-center justify-center rounded-lg transition md:flex",
              light ? "text-[color:var(--surface-ink)] hover:bg-black/5" : "text-white hover:bg-white/10",
            )}
          >
            <ShoppingBag className="h-6 w-6" strokeWidth={1.75} />
            {hydrated && count > 0 ? (
              <span
                className={cn(
                  "absolute right-0.5 top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs font-extrabold",
                  light ? "bg-[color:var(--surface-accent)] text-[color:var(--surface-on-accent)]" : "bg-gold text-ink",
                )}
              >
                {count}
              </span>
            ) : null}
          </button>
        </div>
      </div>
    </header>
  );
}
