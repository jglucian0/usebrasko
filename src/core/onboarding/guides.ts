import type { ModuleKey, StoreModules } from "@/core/store/modules";

import type { OnboardingState } from "./wizard";

/**
 * Mini-roteiros dos módulos opcionais (Fases 2 e 3): aparecem num cartão da assistente no topo da tela do módulo
 * enquanto ele estiver ligado e o dono não tiver dispensado. Regra pura.
 */
export type GuideStep = { title: string; href: string };
export type ModuleGuide = { id: ModuleKey; title: string; intro: string; steps: GuideStep[] };

export const MODULE_GUIDES: Record<ModuleKey, ModuleGuide> = {
  dineIn: {
    id: "dineIn",
    title: "Salão & Mesas",
    intro: "Em três passos o salão fica pronto para o primeiro cliente sentar.",
    steps: [
      { title: "Cadastre as mesas e imprima os QR Codes", href: "/admin/config?aba=salao" },
      { title: "Crie a conta dos garçons", href: "/admin/config?aba=equipe" },
      { title: "Ajuste taxa de serviço e comissão", href: "/admin/config?aba=salao" },
    ],
  },
  erpFinance: {
    id: "erpFinance",
    title: "Gestão avançada",
    intro: "Para o DRE refletir a realidade, siga esta ordem.",
    steps: [
      { title: "Revise o Plano de Contas", href: "/admin/financeiro?aba=contas" },
      { title: "Cadastre insumos e fichas técnicas", href: "/admin/estoque" },
      { title: "Importe o XML das notas de compra", href: "/admin/estoque/importar-xml" },
    ],
  },
  marketing: {
    id: "marketing",
    title: "Marketing, Fidelidade e Cupons",
    intro: "Comece pelo que traz o cliente de volta.",
    steps: [
      { title: "Crie um cupom de boas-vindas", href: "/admin/cupons" },
      { title: "Gere o link e o QR Code com UTM", href: "/admin/marketing" },
      { title: "Configure o programa de fidelidade", href: "/admin/milhas" },
    ],
  },
};

/** O guia a mostrar numa tela: só com o módulo ligado e não dispensado. */
export function guideFor(moduleKey: ModuleKey, modules: StoreModules, state: OnboardingState): ModuleGuide | null {
  if (!modules[moduleKey]) return null;
  if (state.dismissedGuides.includes(moduleKey)) return null;
  return MODULE_GUIDES[moduleKey];
}
