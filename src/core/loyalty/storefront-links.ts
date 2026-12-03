import { resolveLoyalty } from "./program";

export type StorefrontLink = { href: "/#cardapio" | "/milhas"; label: string };

/** Navegação do site no computador: o cardápio e, com o módulo ligado, o programa de fidelidade com o nome da loja. */
export function storefrontLinks(input: { loyaltyEnabled: boolean; loyaltyName?: string | null }): StorefrontLink[] {
  const links: StorefrontLink[] = [{ href: "/#cardapio", label: "Cardápio" }];
  if (input.loyaltyEnabled) links.push({ href: "/milhas", label: resolveLoyalty({ name: input.loyaltyName ?? undefined }).name });
  return links;
}
