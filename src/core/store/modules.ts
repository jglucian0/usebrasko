import { z } from "zod";

/**
 * Módulos opcionais do painel (Progressive Disclosure). O salão continua em `dine_in_settings.enabled`
 * (fonte única); aqui ficam só os dois módulos novos. Regra pura.
 *
 * Loja nova nasce só com o núcleo (nada ligado); a migração liga tudo nas lojas que já existiam.
 */
export type ModuleKey = "dineIn" | "marketing" | "erpFinance";

export type StoreModules = Record<ModuleKey, boolean>;

/** Parte guardada em `store_settings.modules`. */
export type StoredModules = { marketing: boolean; erpFinance: boolean };

export const MODULE_LABELS: Record<ModuleKey, { title: string; description: string }> = {
  dineIn: {
    title: "Salão & Mesas",
    description: "Mesas com QR Code, conta por mesa, app do garçom, reservas e desempenho dos garçons.",
  },
  marketing: {
    title: "Marketing, Fidelidade e Cupons",
    description: "Links e QR Code com UTM, régua de disparos, programa de fidelidade, avaliações e cupons de desconto.",
  },
  erpFinance: {
    title: "Gestão avançada",
    description: "Estoque e fichas técnicas, DRE gerencial, plano de contas e conciliação bancária (OFX).",
  },
};

export const storedModulesSchema = z.object({ marketing: z.boolean(), erpFinance: z.boolean() });

export const CORE_ONLY_MODULES: StoreModules = { dineIn: false, marketing: false, erpFinance: false };
export const ALL_MODULES: StoreModules = { dineIn: true, marketing: true, erpFinance: true };

/** Junta o JSON guardado com o flag do salão. Nulo/inválido = só o núcleo (loja nova). */
export function resolveModules(stored: unknown, dineInEnabled: boolean): StoreModules {
  const parsed = storedModulesSchema.safeParse(stored);
  return {
    dineIn: dineInEnabled,
    marketing: parsed.success ? parsed.data.marketing : false,
    erpFinance: parsed.success ? parsed.data.erpFinance : false,
  };
}
