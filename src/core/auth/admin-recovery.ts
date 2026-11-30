import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

/** Recuperação de senha do painel: regra pura (código, validade, tentativas, senha nova). */
export const ADMIN_RESET_TTL_MS = 15 * 60 * 1000;
export const ADMIN_RESET_MAX_ATTEMPTS = 5;
/** Pedido novo antes disto é ignorado em silêncio (evita spam de e-mail). */
export const ADMIN_RESET_COOLDOWN_MS = 60 * 1000;
export const ADMIN_PASSWORD_MIN = 8;

export function generateAdminResetCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

/** HMAC do código preso ao usuário: o mesmo código não vale para outra conta. */
export function hashAdminResetCode(userId: string, code: string, secret: string): string {
  return createHmac("sha256", secret).update(`${userId}:${code}`).digest("hex");
}

export function adminResetCodeMatches(expectedHex: string, givenHex: string): boolean {
  const a = Buffer.from(expectedHex, "hex");
  const b = Buffer.from(givenHex, "hex");
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b);
}

export type AdminResetState = { expiresAt: Date; attempts: number };

export function isAdminResetUsable(reset: AdminResetState, now: Date = new Date()): boolean {
  return reset.expiresAt.getTime() > now.getTime() && reset.attempts < ADMIN_RESET_MAX_ATTEMPTS;
}

export function isInsideResetCooldown(createdAt: Date, now: Date = new Date()): boolean {
  return now.getTime() - createdAt.getTime() < ADMIN_RESET_COOLDOWN_MS;
}

/** Só dígitos, 6 posições (o usuário pode colar com espaço ou hífen). */
export function normalizeAdminResetCode(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, 6);
}
