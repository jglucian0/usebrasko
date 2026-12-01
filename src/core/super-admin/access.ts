/**
 * Acesso do operador da plataforma ao /super-admin. Totalmente separado do login dos lojistas: cada operador tem a
 * PRÓPRIA senha, guardada só como hash bcrypt na variável `SUPER_ADMIN_USERS` (formato `email:hash,email2:hash2`, com
 * o hash em base64url porque o `$` do bcrypt seria expandido pelo dotenv). Gere a entrada com `npm run super-admin:hash`.
 * Regra pura e sem bcrypt (roda no edge, no middleware); a conferência da senha fica em `infra/auth/super-admin-password.ts`.
 */

export type SuperAdminEnv = { SUPER_ADMIN_USERS?: string };

export type SuperAdminUser = { email: string; hash: string };

/** Senha do operador: o bcrypt só lê os 72 primeiros bytes, então mais que isso não ajuda. */
export const MIN_SUPER_ADMIN_PASSWORD_LENGTH = 12;
export const MAX_SUPER_ADMIN_PASSWORD_LENGTH = 72;

const BCRYPT_HASH = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

export function encodeSuperAdminHash(hash: string): string {
  return btoa(hash).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Devolve o hash bcrypt, ou null se o texto não decodifica para um hash bcrypt válido. */
export function decodeSuperAdminHash(encoded: string): string | null {
  try {
    const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
    const hash = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
    return BCRYPT_HASH.test(hash) ? hash : null;
  } catch {
    return null;
  }
}

/** Uma entrada de `SUPER_ADMIN_USERS`. */
export function formatSuperAdminUser(email: string, hash: string): string {
  return `${email.trim().toLowerCase()}:${encodeSuperAdminHash(hash)}`;
}

/** Operadores válidos (e-mail normalizado + hash). Entrada vazia, sem hash ou com hash inválido é ignorada. */
export function parseSuperAdminUsers(raw: string | undefined): SuperAdminUser[] {
  const users: SuperAdminUser[] = [];
  for (const entry of (raw ?? "").split(",")) {
    const separator = entry.indexOf(":");
    if (separator <= 0) continue;
    const email = entry.slice(0, separator).trim().toLowerCase();
    const hash = decodeSuperAdminHash(entry.slice(separator + 1).trim());
    if (email && hash) users.push({ email, hash });
  }
  return users;
}

export function parseSuperAdminEmails(raw: string | undefined): string[] {
  return parseSuperAdminUsers(raw).map((user) => user.email);
}

export function isSuperAdminEmail(email: string | null | undefined, raw: string | undefined): boolean {
  const normalized = (email ?? "").trim().toLowerCase();
  return normalized.length > 0 && parseSuperAdminEmails(raw).includes(normalized);
}

/** Hash do operador, ou null se o e-mail não está na lista. */
export function findSuperAdminHash(email: string | null | undefined, raw: string | undefined): string | null {
  const normalized = (email ?? "").trim().toLowerCase();
  if (!normalized) return null;
  return parseSuperAdminUsers(raw).find((user) => user.email === normalized)?.hash ?? null;
}

/** A área só liga com ao menos um operador válido; qualquer falta de configuração nega tudo. */
export function superAdminConfigured(env: SuperAdminEnv): boolean {
  return parseSuperAdminUsers(env.SUPER_ADMIN_USERS).length > 0;
}
