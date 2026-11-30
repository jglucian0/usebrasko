import { z } from "zod";

/**
 * Programa de fidelidade GOVERNADO pela plataforma: nome, unidade, mecânica e ícone são definidos pelo operador
 * (painel /super-admin) e só lidos pelo dono da loja. Regra pura, sem banco.
 */
export const LOYALTY_MODES = ["POINTS", "CASHBACK", "BOTH"] as const;
export const LOYALTY_ICONS = ["star", "coins", "gift", "plane"] as const;

export type LoyaltyMode = (typeof LOYALTY_MODES)[number];
export type LoyaltyIcon = (typeof LOYALTY_ICONS)[number];

export type LoyaltyProgram = {
  /** Nome do programa no menu e nas telas (ex.: "Milhas", "Pontos"). */
  name: string;
  /** Unidade que acompanha os números (ex.: "milhas", "pontos", "R$"). */
  unitLabel: string;
  mode: LoyaltyMode;
  icon: LoyaltyIcon;
};

export const DEFAULT_LOYALTY: LoyaltyProgram = { name: "Pontos", unitLabel: "pontos", mode: "CASHBACK", icon: "coins" };

/** O ícone de avião é do tema viagem (programa chamado "Milhas"): outra loja não o usa. */
export function isTravelTheme(name: string): boolean {
  return /milha/i.test(name);
}

export const loyaltyProgramSchema = z
  .object({
    name: z.string().trim().min(1, "Informe o nome do programa.").max(24, "O nome do programa aceita até 24 caracteres."),
    unitLabel: z.string().trim().min(1, "Informe a unidade.").max(12, "A unidade aceita até 12 caracteres."),
    mode: z.enum(LOYALTY_MODES),
    icon: z.enum(LOYALTY_ICONS),
  })
  .refine((v) => v.icon !== "plane" || isTravelTheme(v.name), {
    message: 'O ícone de avião é só para o tema viagem (programa chamado "Milhas").',
    path: ["icon"],
  });

/** Completa o que veio do banco (nulo/parcial/inválido) com os padrões, campo a campo. */
export function resolveLoyalty(raw: { name?: unknown; unitLabel?: unknown; mode?: unknown; icon?: unknown } | null | undefined): LoyaltyProgram {
  const text = (v: unknown, fallback: string, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : fallback);
  const name = text(raw?.name, DEFAULT_LOYALTY.name, 24);
  const mode = LOYALTY_MODES.find((m) => m === raw?.mode) ?? DEFAULT_LOYALTY.mode;
  let icon = LOYALTY_ICONS.find((i) => i === raw?.icon) ?? DEFAULT_LOYALTY.icon;
  if (icon === "plane" && !isTravelTheme(name)) icon = DEFAULT_LOYALTY.icon;
  return { name, unitLabel: text(raw?.unitLabel, DEFAULT_LOYALTY.unitLabel, 12), mode, icon };
}

export const LOYALTY_MODE_LABELS: Record<LoyaltyMode, string> = {
  POINTS: "Pontos",
  CASHBACK: "Cashback",
  BOTH: "Pontos + Cashback",
};

export function loyaltyModeLabel(mode: LoyaltyMode): string {
  return LOYALTY_MODE_LABELS[mode];
}

/** A mecânica acumula pontos/milhas? (BOTH e POINTS) */
export function loyaltyUsesPoints(mode: LoyaltyMode): boolean {
  return mode === "POINTS" || mode === "BOTH";
}

/** A mecânica devolve cashback? (BOTH e CASHBACK) */
export function loyaltyUsesCashback(mode: LoyaltyMode): boolean {
  return mode === "CASHBACK" || mode === "BOTH";
}
