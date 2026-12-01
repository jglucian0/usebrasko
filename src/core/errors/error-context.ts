import type { HostTarget } from "@/core/tenant/host";

/**
 * Qual página de erro mostrar, e para onde leva o botão principal, conforme o endereço acessado. Regra PURA (sem banco
 * nem Next): quem chama só informa o tipo do endereço, o caminho e a loja já resolvida (do cache).
 *
 *  - painel (app., painel.<domínio>, /admin, /super-admin): identidade Brasko, "Voltar para o Painel";
 *  - plataforma (usebrasko.com.br, www): identidade Brasko, "Ir para a Página Inicial";
 *  - loja (<slug>.usebrasko.com.br ou domínio próprio válido): identidade da loja, "Voltar para o Cardápio";
 *  - loja inexistente: identidade Brasko, "Conhecer a Brasko".
 */
export const BRASKO_SITE = "https://usebrasko.com.br";

export type ErrorStore = { name: string; color: string; logoUrl: string | null };
export type ErrorAction = { label: string; href: string };

export type ErrorContext =
  | { kind: "panel"; primary: ErrorAction }
  | { kind: "platform"; primary: ErrorAction }
  | { kind: "store"; store: ErrorStore; primary: ErrorAction }
  | { kind: "store-missing"; primary: ErrorAction };

const startsWithSegment = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);

export function resolveErrorContext(input: { target: HostTarget | null; pathname: string | null; store: ErrorStore | null }): ErrorContext {
  const pathname = input.pathname ?? "";
  const panel = (href: string): ErrorContext => ({ kind: "panel", primary: { label: "Voltar para o Painel", href } });

  if (startsWithSegment(pathname, "/super-admin")) return panel("/super-admin");
  if (startsWithSegment(pathname, "/admin")) return panel("/admin/pedidos");

  const kind = input.target?.kind ?? "NONE";
  if (kind === "PANEL" || kind === "PANEL_OF_DOMAIN") return panel("/admin/pedidos");
  if (kind === "PLATFORM_ROOT") return { kind: "platform", primary: { label: "Ir para a Página Inicial", href: "/" } };
  // Endereço reservado da plataforma (api., painel. no domínio base...): não é loja nem painel.
  if (kind === "UNKNOWN") return { kind: "platform", primary: { label: "Conhecer a Brasko", href: BRASKO_SITE } };

  if (input.store) return { kind: "store", store: input.store, primary: { label: "Voltar para o Cardápio", href: "/" } };
  return { kind: "store-missing", primary: { label: "Conhecer a Brasko", href: BRASKO_SITE } };
}

export type ErrorCopy = { code: "404" | "500"; title: string; message: string };

/** Textos objetivos, sem jargão técnico. */
export function notFoundCopy(kind: ErrorContext["kind"]): ErrorCopy {
  if (kind === "store-missing") {
    return { code: "404", title: "Loja não encontrada", message: "Verifique o endereço digitado ou entre em contato com o restaurante." };
  }
  return { code: "404", title: "Página não encontrada", message: "O endereço que você tentou acessar não existe ou mudou de lugar." };
}

export const SERVER_ERROR_COPY: ErrorCopy = {
  code: "500",
  title: "Algo deu errado",
  message: "Tivemos um problema inesperado. Tente novamente; se continuar, fale com o suporte.",
};

/** Cor do texto (branco ou grafite) que fica legível sobre o fundo informado (#RRGGBB). */
export function readableTextOn(background: string): "#FFFFFF" | "#121417" {
  const hex = /^#[0-9a-fA-F]{6}$/.test(background) ? background.slice(1) : "FF5A1F";
  const [r, g, b] = [0, 2, 4]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.4 ? "#121417" : "#FFFFFF";
}
