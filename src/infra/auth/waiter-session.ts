import { and, eq, sql } from "drizzle-orm";
import { cookies } from "next/headers";

import { db } from "@/infra/db";
import { waiters } from "@/infra/db/schema";
import { createTtlCache } from "@/lib/cache/ttl-cache";

import { sign, verify } from "./session";

/**
 * Sessão do garçom: cookie PRÓPRIO (kind "waiter"), separado do painel. O painel só aceita o cookie "admin", então
 * um garçom logado não consegue abrir nem chamar nada de /admin, e o inverso também vale.
 */
export const WAITER_COOKIE = process.env.NODE_ENV === "production" ? "__Host-waiter_token" : "waiter_token";

/** O garçom fica logado no celular por bastante tempo (a revogação por versão derruba quando preciso). */
const WAITER_TTL_SECONDS = 60 * 60 * 24 * 30;

export type WaiterSession = { waiterId: string; tenantId: string; name: string; tokenVersion: number };

const ACTIVE_TTL_MS = 30_000;
const activeCache = createTtlCache<number | null>({ ttlMs: ACTIVE_TTL_MS });
const cacheKey = (tenantId: string, waiterId: string) => `${tenantId}:${waiterId}`;

export function invalidateWaiterCache(tenantId?: string, waiterId?: string): void {
  if (tenantId && waiterId) activeCache.delete(cacheKey(tenantId, waiterId));
  else activeCache.clear();
}

function cookieOptions(maxAge: number) {
  return { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge };
}

export async function setWaiterSessionCookie(session: WaiterSession): Promise<void> {
  const token = await sign("waiter", session.waiterId, { tenantId: session.tenantId, name: session.name, tv: session.tokenVersion }, WAITER_TTL_SECONDS);
  (await cookies()).set(WAITER_COOKIE, token, cookieOptions(WAITER_TTL_SECONDS));
}

export async function clearWaiterSessionCookie(): Promise<void> {
  (await cookies()).set(WAITER_COOKIE, "", cookieOptions(0));
}

/** Sessão válida E garçom ainda ativo (desativar derruba o acesso em até 30 s). null = não logado. */
export async function getWaiterSession(): Promise<WaiterSession | null> {
  const payload = await verify("waiter", (await cookies()).get(WAITER_COOKIE)?.value);
  if (!payload || typeof payload.tenantId !== "string" || typeof payload.name !== "string") return null;
  const session: WaiterSession = {
    waiterId: payload.sub as string,
    tenantId: payload.tenantId,
    name: payload.name,
    tokenVersion: typeof payload.tv === "number" ? payload.tv : 0,
  };

  const key = cacheKey(session.tenantId, session.waiterId);
  let version = activeCache.get(key);
  if (version === undefined) {
    const [row] = await db
      .select({ tokenVersion: waiters.tokenVersion })
      .from(waiters)
      .where(and(eq(waiters.id, session.waiterId), eq(waiters.tenantId, session.tenantId), eq(waiters.isActive, true)))
      .limit(1);
    version = row ? row.tokenVersion : null;
    activeCache.set(key, version);
  }
  return version !== null && session.tokenVersion === version ? session : null;
}

/** Derruba todas as sessões do garçom (logout / troca de senha). */
export async function revokeWaiterSessions(tenantId: string, waiterId: string): Promise<void> {
  await db
    .update(waiters)
    .set({ tokenVersion: sql`${waiters.tokenVersion} + 1` })
    .where(and(eq(waiters.id, waiterId), eq(waiters.tenantId, tenantId)));
  invalidateWaiterCache(tenantId, waiterId);
}
