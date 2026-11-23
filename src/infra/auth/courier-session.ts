import { and, eq, sql } from "drizzle-orm";
import { cookies } from "next/headers";

import { db } from "@/infra/db";
import { couriers } from "@/infra/db/schema";
import { createTtlCache } from "@/lib/cache/ttl-cache";

import { sign, verify } from "./session";

/**
 * Sessão do entregador: cookie PRÓPRIO (kind "courier"), separado do painel. O painel só aceita o cookie "admin", então
 * um entregador logado não consegue abrir nem chamar nada de /admin, e o inverso também vale.
 */
export const COURIER_COOKIE = process.env.NODE_ENV === "production" ? "__Host-courier_token" : "courier_token";

/** O entregador fica logado no celular por bastante tempo (a revogação por versão derruba quando preciso). */
const COURIER_TTL_SECONDS = 60 * 60 * 24 * 30;

export type CourierSession = { courierId: string; tenantId: string; name: string; tokenVersion: number };

const ACTIVE_TTL_MS = 30_000;
const activeCache = createTtlCache<number | null>({ ttlMs: ACTIVE_TTL_MS });
const cacheKey = (tenantId: string, courierId: string) => `${tenantId}:${courierId}`;

export function invalidateCourierCache(tenantId?: string, courierId?: string): void {
  if (tenantId && courierId) activeCache.delete(cacheKey(tenantId, courierId));
  else activeCache.clear();
}

function cookieOptions(maxAge: number) {
  return { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge };
}

export async function setCourierSessionCookie(session: CourierSession): Promise<void> {
  const token = await sign("courier", session.courierId, { tenantId: session.tenantId, name: session.name, tv: session.tokenVersion }, COURIER_TTL_SECONDS);
  (await cookies()).set(COURIER_COOKIE, token, cookieOptions(COURIER_TTL_SECONDS));
}

export async function clearCourierSessionCookie(): Promise<void> {
  (await cookies()).set(COURIER_COOKIE, "", cookieOptions(0));
}

/** Sessão válida E entregador ainda ativo (desativar derruba o acesso em até 30 s). null = não logado. */
export async function getCourierSession(): Promise<CourierSession | null> {
  const payload = await verify("courier", (await cookies()).get(COURIER_COOKIE)?.value);
  if (!payload || typeof payload.tenantId !== "string" || typeof payload.name !== "string") return null;
  const session: CourierSession = {
    courierId: payload.sub as string,
    tenantId: payload.tenantId,
    name: payload.name,
    tokenVersion: typeof payload.tv === "number" ? payload.tv : 0,
  };

  const key = cacheKey(session.tenantId, session.courierId);
  let version = activeCache.get(key);
  if (version === undefined) {
    const [row] = await db
      .select({ tokenVersion: couriers.tokenVersion })
      .from(couriers)
      .where(and(eq(couriers.id, session.courierId), eq(couriers.tenantId, session.tenantId), eq(couriers.isActive, true)))
      .limit(1);
    version = row ? row.tokenVersion : null;
    activeCache.set(key, version);
  }
  return version !== null && session.tokenVersion === version ? session : null;
}

/** Derruba todas as sessões do entregador (logout / troca de senha). */
export async function revokeCourierSessions(tenantId: string, courierId: string): Promise<void> {
  await db
    .update(couriers)
    .set({ tokenVersion: sql`${couriers.tokenVersion} + 1` })
    .where(and(eq(couriers.id, courierId), eq(couriers.tenantId, tenantId)));
  invalidateCourierCache(tenantId, courierId);
}
