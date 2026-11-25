/**
 * Fichas que usam outro produto como componente (combo = lanche + refri). Regra pura: detecta ciclo
 * (A dentro de B e B dentro de A), que faria a baixa de estoque rodar para sempre.
 */

/** Profundidade máxima de combos dentro de combos na baixa de estoque. */
export const MAX_COMPONENT_DEPTH = 8;

/**
 * Salvar a ficha de `target` com estes componentes fecha um ciclo? `graph` = produto -> componentes que ELE já usa
 * (sem contar a ficha de `target`, que está sendo substituída). Ciclo = o próprio produto, ou algum componente
 * que (direta ou indiretamente) já usa `target`.
 */
export function findRecipeCycle(target: string, components: readonly string[], graph: ReadonlyMap<string, readonly string[]>): boolean {
  const seen = new Set<string>();
  const stack = [...components];
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (id === target) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    stack.push(...(graph.get(id) ?? []));
  }
  return false;
}
