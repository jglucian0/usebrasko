/**
 * Acesso do operador da plataforma ao /super-admin. Totalmente separado do login dos lojistas: a lista de e-mails
 * (`SUPER_ADMIN_EMAILS`, separados por vírgula) e o segredo (`SUPER_ADMIN_SECRET`) só existem no ambiente. Regra pura.
 */

export const MIN_SUPER_ADMIN_SECRET_LENGTH = 16;

export type SuperAdminEnv = { SUPER_ADMIN_EMAILS?: string; SUPER_ADMIN_SECRET?: string };

export function parseSuperAdminEmails(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isSuperAdminEmail(email: string | null | undefined, raw: string | undefined): boolean {
  const normalized = (email ?? "").trim().toLowerCase();
  return normalized.length > 0 && parseSuperAdminEmails(raw).includes(normalized);
}

/** Comparação em tempo (quase) constante: o tempo não revela quantos caracteres batem. */
export function safeEqualText(a: string, b: string): boolean {
  const left = new TextEncoder().encode(a);
  const right = new TextEncoder().encode(b);
  let diff = left.length ^ right.length;
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i++) diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  return diff === 0;
}

/** A área só liga com e-mails cadastrados E um segredo forte; qualquer falta de configuração nega tudo. */
export function superAdminConfigured(env: SuperAdminEnv): boolean {
  return parseSuperAdminEmails(env.SUPER_ADMIN_EMAILS).length > 0 && (env.SUPER_ADMIN_SECRET ?? "").length >= MIN_SUPER_ADMIN_SECRET_LENGTH;
}

/** E-mail na lista e senha igual ao segredo. */
export function checkSuperAdminLogin(input: { email: string; password: string }, env: SuperAdminEnv): boolean {
  if (!superAdminConfigured(env)) return false;
  const emailOk = isSuperAdminEmail(input.email, env.SUPER_ADMIN_EMAILS);
  const secretOk = safeEqualText(input.password, env.SUPER_ADMIN_SECRET ?? "");
  return emailOk && secretOk;
}
