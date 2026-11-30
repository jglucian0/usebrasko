import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { isSuperAdminEmail, superAdminConfigured } from "@/core/super-admin/access";

import { sign, verify } from "./session";

/**
 * Sessão do operador da plataforma. Token de tipo próprio (`superadmin`) e cookie próprio: nunca vale como sessão de
 * lojista (`verifyAdminToken` só aceita `admin`) nem o contrário. Sair da lista `SUPER_ADMIN_EMAILS` derruba o acesso
 * na hora, porque a lista é conferida a cada verificação.
 */
export const SUPER_ADMIN_COOKIE = process.env.NODE_ENV === "production" ? "__Host-super_admin_token" : "super_admin_token";
const SUPER_ADMIN_TTL_SECONDS = 60 * 60 * 4; // 4h

export type SuperAdminSession = { email: string };

export function signSuperAdminToken(email: string): Promise<string> {
  return sign("superadmin", email.trim().toLowerCase(), {}, SUPER_ADMIN_TTL_SECONDS);
}

export async function verifySuperAdminToken(token: string | undefined): Promise<SuperAdminSession | null> {
  const payload = await verify("superadmin", token);
  if (!payload) return null;
  const env = { SUPER_ADMIN_EMAILS: process.env.SUPER_ADMIN_EMAILS, SUPER_ADMIN_SECRET: process.env.SUPER_ADMIN_SECRET };
  if (!superAdminConfigured(env) || !isSuperAdminEmail(payload.sub, env.SUPER_ADMIN_EMAILS)) return null;
  return { email: payload.sub as string };
}

export async function setSuperAdminSessionCookie(email: string): Promise<void> {
  (await cookies()).set(SUPER_ADMIN_COOKIE, await signSuperAdminToken(email), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: SUPER_ADMIN_TTL_SECONDS,
  });
}

export async function clearSuperAdminSessionCookie(): Promise<void> {
  (await cookies()).set(SUPER_ADMIN_COOKIE, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: 0 });
}

export async function getSuperAdminSession(): Promise<SuperAdminSession | null> {
  return verifySuperAdminToken((await cookies()).get(SUPER_ADMIN_COOKIE)?.value);
}

/** Páginas do /super-admin: sem sessão de operador volta ao login. */
export async function requireSuperAdmin(): Promise<SuperAdminSession> {
  const session = await getSuperAdminSession();
  if (!session) redirect("/super-admin/login");
  return session;
}
