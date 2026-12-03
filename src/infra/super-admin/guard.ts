/**
 * Quem pode agir como operador: sessão válida E autenticador ligado. Fica fora de `super-admin-session.ts` porque o
 * middleware (edge) importa aquele arquivo e não pode tocar no banco.
 */
import { redirect } from "next/navigation";

import { getSuperAdminSession, requireSuperAdmin, type SuperAdminSession } from "@/infra/auth/super-admin-session";

import { consumeTotp, totpState } from "./totp";

export const SECURITY_PATH = "/super-admin/seguranca";

/** Páginas do operador (menos a de segurança): sem autenticador, vai configurá-lo. */
export async function requireOperator(): Promise<SuperAdminSession> {
  const session = await requireSuperAdmin();
  if ((await totpState(session.email)) === "NOT_ENABLED") redirect(SECURITY_PATH);
  return session;
}

export async function getOperator(): Promise<SuperAdminSession | null> {
  const session = await getSuperAdminSession();
  if (!session) return null;
  return (await totpState(session.email)) === "NOT_ENABLED" ? null : session;
}

export const REAUTH_ERROR = "Código do autenticador incorreto ou já usado. Espere o próximo e tente de novo.";

/** Ação sensível pede um código NOVO (uma sessão aberta e esquecida não basta). */
export async function reauthenticate(email: string, code: unknown): Promise<boolean> {
  const state = await totpState(email);
  if (state === "UNAVAILABLE") return true;
  return typeof code === "string" && (await consumeTotp(email, code));
}
