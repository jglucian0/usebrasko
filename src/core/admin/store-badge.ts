/** Badge da loja ativa no topo da sidebar. Puro: usa só o que o painel já tem em cache (nome, cor, estado aberto/fechado). */

export const FALLBACK_STORE_NAME = "Minha loja";
export const FALLBACK_STORE_COLOR = "#FF5A1F";

export type StoreBadge = {
  name: string;
  initial: string;
  color: string;
  /** Logo cadastrada (URL https); ausente = a inicial colorida. */
  logoUrl: string | null;
  /** null = ainda não sabemos (carregando): o badge não afirma nem "Aberta" nem "Fechada". */
  statusLabel: "Aberta" | "Fechada" | null;
};

const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export function buildStoreBadge(input: { name?: string | null; color?: string | null; logoUrl?: string | null; isOpen?: boolean | null }): StoreBadge {
  const name = input.name?.trim() || FALLBACK_STORE_NAME;
  const color = input.color && HEX_COLOR.test(input.color.trim()) ? input.color.trim() : FALLBACK_STORE_COLOR;
  const initial = (Array.from(name)[0] ?? "L").toLocaleUpperCase("pt-BR");
  const statusLabel = input.isOpen === true ? "Aberta" : input.isOpen === false ? "Fechada" : null;
  const logoUrl = input.logoUrl?.trim().startsWith("https://") ? input.logoUrl.trim() : null;
  return { name, initial, color, logoUrl, statusLabel };
}
