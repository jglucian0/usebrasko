/** Rotas do site institucional (usebrasko.com.br). Fonte única do sitemap, do roteamento e da rota dinâmica. Regra pura. */

export const FEATURE_SLUGS = ["whatsapp", "cardapio-digital", "gestor-pedidos", "fidelidade-cupons", "relatorios"] as const;

export type FeatureSlug = (typeof FEATURE_SLUGS)[number];

export function isFeatureSlug(value: string): value is FeatureSlug {
  return (FEATURE_SLUGS as readonly string[]).includes(value);
}

/** Pasta interna do grupo (marketing) para as páginas cujo endereço público também existe nas lojas. */
export const PLATFORM_INTERNAL_PREFIX = "/site";

/** Endereço público no domínio raiz -> página interna. O middleware reescreve; o endereço do navegador não muda. */
export const PLATFORM_REWRITES: Readonly<Record<string, string>> = {
  "/": PLATFORM_INTERNAL_PREFIX,
  "/termos": `${PLATFORM_INTERNAL_PREFIX}/termos`,
  "/privacidade": `${PLATFORM_INTERNAL_PREFIX}/privacidade`,
};

/** Páginas institucionais públicas (entram no sitemap da raiz). */
export const PLATFORM_SITE_PATHS: readonly string[] = [
  "/",
  ...FEATURE_SLUGS.map((slug) => `/funcionalidades/${slug}`),
  "/planos",
  "/calculadora-cmv",
  "/sobre",
  "/loja-modelo",
  "/comecar",
  "/termos",
  "/privacidade",
];
