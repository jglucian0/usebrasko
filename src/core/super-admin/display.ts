import { loyaltyModeLabel, type LoyaltyProgram } from "@/core/loyalty/program";
import type { StoreModules } from "@/core/store/modules";

/** Endereço que o operador vê na lista: o domínio próprio, ou o da plataforma ({slug}.{base}), ou só o slug. */
export function tenantAddress(input: { slug: string; host: string | null; baseDomain: string | null }): string {
  if (input.host) return input.host;
  return input.baseDomain ? `${input.slug}.${input.baseDomain}` : input.slug;
}

const MODULE_NAMES: Record<keyof StoreModules, string> = { dineIn: "Salão", marketing: "Marketing", erpFinance: "Gestão" };

/** Módulos ligados, em texto curto; nenhum = "Só o núcleo". */
export function activeModuleNames(modules: StoreModules): string[] {
  return (Object.keys(MODULE_NAMES) as Array<keyof StoreModules>).filter((k) => modules[k]).map((k) => MODULE_NAMES[k]);
}

/** "Milhas · Pontos + Cashback" */
export function loyaltySummary(program: LoyaltyProgram): string {
  return `${program.name} · ${loyaltyModeLabel(program.mode)}`;
}
