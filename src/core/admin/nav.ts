import type { AdminRole } from "@/core/schemas/common";
import type { LoyaltyProgram } from "@/core/loyalty/program";
import type { ModuleKey, StoreModules } from "@/core/store/modules";

export type NavItemDef = {
  id: string;
  href: string;
  label: string;
  ownerOnly?: boolean;
  /** Mostra o contador de pedidos novos. */
  badge?: "newOrders";
  /** Só aparece com este módulo ligado. */
  module?: ModuleKey;
  /** O rótulo é o nome do programa de fidelidade da loja (definido pela plataforma). */
  loyalty?: true;
};

export type NavSectionDef = { title: string; items: readonly NavItemDef[] };

export const NAV_SECTIONS: readonly NavSectionDef[] = [
  {
    title: "Operação",
    items: [
      { id: "pedidos", href: "/admin/pedidos", label: "Pedidos", badge: "newOrders" },
      { id: "mesas", href: "/admin/mesas", label: "Mesas", module: "dineIn" },
      { id: "cardapio", href: "/admin/cardapio", label: "Cardápio" },
      { id: "despacho", href: "/admin/despacho", label: "Entregas" },
    ],
  },
  {
    title: "Crescimento",
    items: [
      { id: "marketing", href: "/admin/marketing", label: "Marketing", ownerOnly: true, module: "marketing" },
      { id: "milhas", href: "/admin/milhas", label: "Fidelidade", ownerOnly: true, module: "marketing", loyalty: true },
      { id: "cupons", href: "/admin/cupons", label: "Cupons", ownerOnly: true, module: "marketing" },
    ],
  },
  {
    title: "Gestão",
    items: [
      { id: "financeiro", href: "/admin/financeiro", label: "Financeiro", ownerOnly: true },
      { id: "garcons", href: "/admin/garcons", label: "Garçons", ownerOnly: true, module: "dineIn" },
      { id: "entregadores", href: "/admin/entregadores", label: "Entregadores", ownerOnly: true },
      { id: "estoque", href: "/admin/estoque", label: "Estoque", ownerOnly: true, module: "erpFinance" },
      { id: "clientes", href: "/admin/clientes", label: "Clientes", ownerOnly: true },
      { id: "entregas", href: "/admin/entregas", label: "Áreas e Frete", ownerOnly: true },
      { id: "falhas", href: "/admin/falhas", label: "Falhas", ownerOnly: true },
      { id: "config", href: "/admin/config", label: "Configurações", ownerOnly: true },
    ],
  },
];

/** Texto do item no menu: o programa de fidelidade mostra o nome que a plataforma definiu para a loja. */
export function navItemLabel(item: NavItemDef, loyalty?: LoyaltyProgram): string {
  return item.loyalty && loyalty ? loyalty.name : item.label;
}

/** Itens que o usuário vê: respeita o papel e os módulos ligados. */
export function visibleNavItems(section: NavSectionDef, role: AdminRole, modules: StoreModules): NavItemDef[] {
  return section.items.filter((item) => (!item.ownerOnly || role === "OWNER") && (!item.module || modules[item.module]));
}

/** Abas do financeiro que pedem o módulo de gestão avançada. */
export const ERP_FINANCE_TAB_IDS: readonly string[] = ["dre", "contas", "conciliacao"];

/** A aba em que o usuário já está continua visível (ex.: abriu a DRE por um link antigo). */
export function visibleFinanceTabs<T extends { id: string }>(tabs: readonly T[], modules: StoreModules, activeId?: string): T[] {
  return tabs.filter((t) => modules.erpFinance || t.id === activeId || !ERP_FINANCE_TAB_IDS.includes(t.id));
}

/** Durante a ativação guiada o menu mostra só o essencial; o resto aparece quando a loja é ativada. */
export const ONBOARDING_NAV_IDS: readonly string[] = ["pedidos", "cardapio", "entregas", "config"];

export function onboardingNavItems(items: NavItemDef[]): NavItemDef[] {
  return items.filter((item) => ONBOARDING_NAV_IDS.includes(item.id));
}
