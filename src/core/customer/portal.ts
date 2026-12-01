import { z } from "zod";

/**
 * Perfil de experiência da área do cliente (/meus-pedidos), governado pelo operador no /super-admin.
 * `PASSPORT_TRAVEL` é o tema de viagem da Passaporte Burguer (avião, carimbos, milhas, embarques);
 * `STANDARD` é a área limpa das demais lojas. Regra pura, sem banco.
 */
export const CUSTOMER_PORTAL_THEMES = ["STANDARD", "PASSPORT_TRAVEL"] as const;
export type CustomerPortalTheme = (typeof CUSTOMER_PORTAL_THEMES)[number];

export const CUSTOMER_PORTAL_THEME_LABELS: Record<CustomerPortalTheme, string> = {
  STANDARD: "Padrão Brasko",
  PASSPORT_TRAVEL: "Temático Passaporte/Viagem",
};

export const customerPortalThemeSchema = z.enum(CUSTOMER_PORTAL_THEMES);

export type CustomerPortalConfig = {
  theme: CustomerPortalTheme;
  /** Coleção de carimbos (só faz sentido no tema de viagem). */
  enableStampsCollection: boolean;
};

export const DEFAULT_CUSTOMER_PORTAL: CustomerPortalConfig = { theme: "STANDARD", enableStampsCollection: false };

/** Completa o que veio do banco (nulo/inválido) com o padrão. Carimbos só valem no tema de viagem. */
export function resolveCustomerPortal(raw: { theme?: unknown; enableStampsCollection?: unknown } | null | undefined): CustomerPortalConfig {
  const theme = CUSTOMER_PORTAL_THEMES.find((t) => t === raw?.theme) ?? DEFAULT_CUSTOMER_PORTAL.theme;
  return { theme, enableStampsCollection: theme === "PASSPORT_TRAVEL" && raw?.enableStampsCollection === true };
}

/** Cor da loja usável em estilo inline; cor inválida cai num laranja neutro. */
export function safePrimaryColor(color: unknown): string {
  return typeof color === "string" && /^#[0-9a-fA-F]{6}$/.test(color) ? color : "#FF5A1F";
}

/** Cor do texto sobre a cor da loja (preto ou branco, conforme a luminância). */
export function readableOn(color: string): string {
  const hex = safePrimaryColor(color).slice(1);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6 ? "#111827" : "#FFFFFF";
}
