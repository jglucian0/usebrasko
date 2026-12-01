/**
 * Pedido mínimo para ENTREGA, sobre o subtotal dos produtos (sem taxa). Retirada não tem mínimo.
 * O valor é o cadastrado por cada loja (Configurações). Não existe piso global: antes havia R$ 33,00 fixo para todas as
 * lojas, o que ignorava o valor que o dono configurava (a Passaporte já tem R$ 33,00 cadastrado, então não muda).
 */
export function effectiveMinOrderCents(tenantMinCents: number): number {
  return Number.isFinite(tenantMinCents) && tenantMinCents > 0 ? Math.round(tenantMinCents) : 0;
}

export function minOrderMessage(minCents: number, missingCents: number): string {
  const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  return `Pedido mínimo de ${brl(minCents)} para entrega (faltam ${brl(missingCents)})`;
}
