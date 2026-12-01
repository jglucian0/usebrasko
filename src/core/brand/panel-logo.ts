/**
 * O painel (menu lateral) tem logo próprio, separado do logo do cardápio. Sem logo do painel, usa o do cardápio; sem
 * nenhum dos dois, o menu mostra a inicial colorida da loja. Regra pura.
 */
export function panelLogoFor(panelLogoUrl: string | null | undefined, storefrontLogoUrl: string | null | undefined): string | null {
  const panel = panelLogoUrl?.trim();
  if (panel) return panel;
  const storefront = storefrontLogoUrl?.trim();
  return storefront || null;
}
