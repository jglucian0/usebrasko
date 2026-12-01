import { ARMAZEM_DONA_LUIZA_HERO } from "./armazem-dona-luiza";
import { PASSPORT_HERO_CONTENT } from "./passaporte";
import type { HeroContent } from "./types";

/**
 * Conteúdo do hero de cada loja, pelo `slug`. Para uma loja nova: crie `heroes/<slug>.ts` (copie o de outra loja),
 * ponha as fotos em `public/heroes/<slug>/` e registre aqui. Loja que não aparece usa o hero original da Passaporte.
 */
const HERO_CONTENT_BY_SLUG: Record<string, HeroContent> = {
  /* O cadastro da loja pode ter sido criado sem os hifens. */
  armazemdonaluiza: ARMAZEM_DONA_LUIZA_HERO,
};

export function heroContentFor(slug: string | null | undefined): HeroContent {
  return (slug ? HERO_CONTENT_BY_SLUG[slug] : undefined) ?? PASSPORT_HERO_CONTENT;
}
