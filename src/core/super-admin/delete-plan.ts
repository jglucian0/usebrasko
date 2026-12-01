/**
 * Exclusão de loja pelo operador. Apagar a loja apaga TUDO dela em cascata (cardápio, clientes, pedidos, financeiro,
 * estoque...) e não tem volta; por isso a regra é rígida. Regra pura.
 */
export type DeleteCheckInput = {
  slug: string;
  /** O que o operador digitou para confirmar (deve ser o slug da loja). */
  confirmSlug: string;
  /** Slug da loja padrão da plataforma (DEFAULT_TENANT_SLUG): nunca pode ser apagada. */
  defaultSlug: string;
  /** Quantos pedidos a loja tem. */
  orderCount: number;
  /** O operador marcou que aceita apagar também os pedidos. */
  includeOrders: boolean;
};

export type DeleteCheck = { ok: true } | { ok: false; error: string; field?: "confirmSlug" | "includeOrders" };

export function checkTenantDeletion(input: DeleteCheckInput): DeleteCheck {
  if (input.slug === input.defaultSlug) {
    return { ok: false, error: "A loja padrão da plataforma não pode ser excluída." };
  }
  if (input.confirmSlug.trim().toLowerCase() !== input.slug) {
    return { ok: false, error: `Para excluir, digite o slug da loja: ${input.slug}`, field: "confirmSlug" };
  }
  if (input.orderCount > 0 && !input.includeOrders) {
    return {
      ok: false,
      error: `Esta loja tem ${input.orderCount} pedido(s). Excluir apaga também o histórico de pedidos e o financeiro dela, sem volta. Marque a opção para confirmar.`,
      field: "includeOrders",
    };
  }
  return { ok: true };
}
