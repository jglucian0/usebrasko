/**
 * Rotas internas (operacionais e transacionais) que nenhum buscador deve indexar, em QUALQUER domínio. Fonte única do
 * robots.txt e do cabeçalho X-Robots-Tag do middleware. Regra pura.
 */
export const PRIVATE_PATH_PREFIXES = [
  "/admin",
  "/super-admin",
  "/garcom",
  "/entregador",
  "/api",
  "/pedido",
  "/pedidos",
  "/pagamento",
  "/checkout",
  "/login",
  "/carrinho",
  "/cardapio-rapido",
  "/completar-cadastro",
  "/mesa",
  "/milhas",
  "/meus-pedidos",
  "/meu-passaporte",
] as const;

/** A rota é interna? Compara por segmento: "/pedido" cobre "/pedido/1", nunca "/pedidos-especiais". */
export function isPrivatePath(pathname: string): boolean {
  return PRIVATE_PATH_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/** Linhas `Disallow` do robots.txt: sem barra final, para cobrir também a própria rota ("/checkout"). */
export function robotsDisallow(): string[] {
  return PRIVATE_PATH_PREFIXES.map((prefix) => (prefix === "/api" ? "/api/" : prefix));
}
