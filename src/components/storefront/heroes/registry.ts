import type { CatalogCategory } from "@/core/schemas/product";

import { ARMAZEM_DONA_LUIZA_HERO } from "./armazem-dona-luiza";
import { buildDefaultStoreHero } from "./padrao";
import { PASSPORT_HERO_CONTENT } from "./passaporte";
import type { HeroContent } from "./types";
import { PASSPORT_SLUG } from "@/core/themes/passport-travel/identity";

/**
 * Conteúdo do hero de cada loja, pelo `slug`. Para um hero próprio: crie `heroes/<slug>.ts` (copie o de outra loja),
 * ponha as fotos em `public/heroes/<slug>/` e registre aqui.
 *
 * Quem não aparece aqui: a loja de marca própria (a Passaporte) mantém o hero original; TODA outra loja recebe o hero
 * padrão (layout do Armazém, montado com o nome, o nicho e as categorias dela: `padrao.ts`).
 */
const HERO_CONTENT_BY_SLUG: Record<string, HeroContent> = {
  [PASSPORT_SLUG]: PASSPORT_HERO_CONTENT,
  armazemdonaluiza: ARMAZEM_DONA_LUIZA_HERO,
};

export type HeroStoreContext = {
  name: string;
  niche?: string | null;
  categories: CatalogCategory[];
  /** Loja de marca própria (a Passaporte): nunca recebe o hero padrão. */
  flagship?: boolean;
};

export function heroContentFor(slug: string | null | undefined, store?: HeroStoreContext): HeroContent {
  const own = slug ? HERO_CONTENT_BY_SLUG[slug] : undefined;
  if (own) return own;
  if (store?.flagship) return PASSPORT_HERO_CONTENT;
  return buildDefaultStoreHero({ name: store?.name ?? "", niche: store?.niche, categories: store?.categories ?? [] });
}
