/** Conferência da gaveta (caixa físico) do turno. Regra pura. */

export type DrawerReconciliation = {
  /** Abertura + vendas em dinheiro - sangrias/compras pagas em dinheiro. */
  expectedCents: number;
  /** Contado - esperado: negativo = falta dinheiro; positivo = sobra. */
  differenceCents: number | null;
  status: "OPEN" | "BALANCED" | "SHORT" | "OVER";
};

export function reconcileCashDrawer(input: {
  openingCents: number;
  cashSalesCents: number;
  withdrawalsCents: number;
  /** Suprimentos (dinheiro posto na gaveta durante o turno). */
  suppliesCents?: number;
  /** Nulo enquanto o turno não foi fechado. */
  countedCents: number | null;
}): DrawerReconciliation {
  const expectedCents = input.openingCents + input.cashSalesCents + (input.suppliesCents ?? 0) - input.withdrawalsCents;
  if (input.countedCents === null) return { expectedCents, differenceCents: null, status: "OPEN" };
  const differenceCents = input.countedCents - expectedCents;
  return {
    expectedCents,
    differenceCents,
    status: differenceCents === 0 ? "BALANCED" : differenceCents < 0 ? "SHORT" : "OVER",
  };
}
