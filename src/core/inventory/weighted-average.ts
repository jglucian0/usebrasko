/**
 * Custo médio ponderado e valorização do estoque. Custos em micro-centavos por unidade base
 * (1 centavo = 1.000.000), o que dá precisão para insumos baratos vendidos por grama.
 * A aritmética usa BigInt: qty × custo estoura os 53 bits de um number com facilidade.
 */

export type StockState = { qty: number; avgCostMicro: number };

const MICRO = 1_000_000n;

/** Divisão inteira arredondada (meio para cima), só para positivos. */
function divRound(numerator: bigint, denominator: bigint): bigint {
  return (numerator * 2n + denominator) / (denominator * 2n);
}

/** Custo unitário em micro-centavos de uma compra: total pago / quantidade na unidade base. */
export function unitCostMicro(totalCostCents: number, qty: number): number {
  if (!(qty > 0)) throw new Error("Quantidade inválida.");
  return Number(divRound(BigInt(totalCostCents) * MICRO, BigInt(qty)));
}

/** Custo em centavos de `qty` unidades base ao custo médio informado. */
export function costCents(qty: number, avgCostMicro: number): number {
  if (qty <= 0 || avgCostMicro <= 0) return 0;
  return Number(divRound(BigInt(qty) * BigInt(avgCostMicro), MICRO));
}

/**
 * Entrada de compra: novo custo médio = (estoque × custo atual + valor da compra) / (estoque + compra).
 * Com estoque zerado ou negativo (vendeu antes de lançar a nota) o custo recomeça no da compra.
 * Espelhado em SQL em `infra/inventory/purchase.ts`: mudou aqui, mude lá.
 */
export function applyPurchase(state: StockState, purchase: { qty: number; totalCostCents: number }): StockState {
  if (!Number.isInteger(purchase.qty) || purchase.qty <= 0) throw new Error("Quantidade de compra inválida.");
  const qty = state.qty + purchase.qty;
  const purchaseMicro = BigInt(purchase.totalCostCents) * MICRO;
  const avg =
    state.qty <= 0
      ? divRound(purchaseMicro, BigInt(purchase.qty))
      : divRound(BigInt(state.qty) * BigInt(state.avgCostMicro) + purchaseMicro, BigInt(qty));
  return { qty, avgCostMicro: Number(avg) };
}

/** Saída (positivo) ou reposição (negativo) de estoque: o custo médio não muda. */
export function applyConsumption(state: StockState, consumedQty: number): StockState {
  return { qty: state.qty - consumedQty, avgCostMicro: state.avgCostMicro };
}
