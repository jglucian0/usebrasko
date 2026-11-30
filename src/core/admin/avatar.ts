/** Foto de perfil e logo: só aceitamos imagens que o próprio painel enviou ao armazenamento da plataforma. */

/** A URL vem do nosso armazenamento público (nunca um endereço qualquer digitado/forjado)? */
export function isOwnImageUrl(url: string, publicBase: string | undefined): boolean {
  if (!publicBase) return false;
  try {
    const base = new URL(publicBase.replace(/\/+$/, "") + "/");
    const target = new URL(url);
    return target.protocol === "https:" && target.host === base.host && target.pathname.startsWith(base.pathname);
  } catch {
    return false;
  }
}

/** A foto precisa estar na pasta do próprio usuário/loja: `<loja>/<pasta>/arquivo`. */
export function imageBelongsToTenant(url: string, tenantId: string, folder: "avatar" | "logo"): boolean {
  try {
    return new URL(url).pathname.includes(`/${tenantId}/${folder}/`);
  } catch {
    return false;
  }
}

/** Inicial para o avatar sem foto. */
export function initialOf(name: string | null | undefined, fallback = "?"): string {
  return (Array.from((name ?? "").trim())[0] ?? fallback).toLocaleUpperCase("pt-BR");
}
