import { isAcceptedMediaUrl } from "@/core/media/urls";

/** Foto de perfil e logo: só aceitamos imagens que o próprio painel enviou ao armazenamento da plataforma. */

/** A URL vem do nosso armazenamento público (nunca um endereço qualquer digitado/forjado)? */
export function isOwnImageUrl(url: string, publicBase: string | undefined, extraHosts?: string): boolean {
  if (!publicBase && !extraHosts) return false;
  /* Aceita o CDN configurado, o da plataforma (cdn.usebrasko.com.br), o antigo (transição) e MEDIA_EXTRA_HOSTS. */
  return isAcceptedMediaUrl(url, { publicBase, extraHosts });
}

/** A foto precisa estar na pasta do próprio usuário/loja: `<loja>/<pasta>/arquivo`. */
export function imageBelongsToTenant(url: string, tenantId: string, folder: "avatar" | "logo"): boolean {
  try {
    return new URL(url).pathname.includes(`/${tenantId}/${folder}/`);
  } catch {
    return false;
  }
}

/**
 * Foto de produto: quando o endereço é do NOSSO armazenamento, precisa estar na pasta desta loja (`<loja>/...`). Link
 * externo e caminho do próprio site continuam aceitos. Devolve a mensagem de erro ou null.
 */
export function checkProductImage(url: string, tenantId: string, publicBase: string | undefined, extraHosts?: string): string | null {
  if (!isOwnImageUrl(url, publicBase, extraHosts)) return null;
  const path = new URL(url).pathname;
  /* Endereço com ".." ou barra codificada poderia apontar para fora da pasta que aparenta. */
  const forged = /%2e|%2f/i.test(url) || url.includes("..");
  return !forged && path.startsWith(`/${tenantId}/`) ? null : "Esta foto não é da sua loja. Envie a imagem pelo botão de envio.";
}

/** Inicial para o avatar sem foto. */
export function initialOf(name: string | null | undefined, fallback = "?"): string {
  return (Array.from((name ?? "").trim())[0] ?? fallback).toLocaleUpperCase("pt-BR");
}
