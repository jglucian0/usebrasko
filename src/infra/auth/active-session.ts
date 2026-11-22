import { and, eq, sql } from "drizzle-orm";

import { db } from "@/infra/db";
import { adminUsers } from "@/infra/db/schema";
import { createTtlCache } from "@/lib/cache/ttl-cache";

import { getAdminSession, type AdminSession } from "./session";

/** Quanto tempo (no máximo) um operador desativado ainda passa pela checagem no isolate. */
const ACTIVE_TTL_MS = 30_000;
/** Versão da sessão do usuário; null = inativo/inexistente. */
const activeCache = createTtlCache<number | null>({ ttlMs: ACTIVE_TTL_MS });

const cacheKey = (tenantId: string, userId: string) => `${tenantId}:${userId}`;

/** Esquece o resultado em cache (logout/desativação). Sem argumentos, limpa tudo. */
export function invalidateAdminActiveCache(tenantId?: string, userId?: string): void {
  if (tenantId && userId) activeCache.delete(cacheKey(tenantId, userId));
  else activeCache.clear();
}

/**
 * Sessão admin válida E com o usuário ainda ativo no banco.
 * O JWT é stateless; sem esta checagem, desativar um operador não derrubaria o acesso dele.
 * O resultado fica 30s em memória do isolate para não consultar o Neon a cada polling.
 * Fica fora de session.ts porque o middleware (edge) importa aquele arquivo.
 */
export async function getActiveAdminSession(): Promise<AdminSession | null> {
  const session = await getAdminSession();
  if (!session) return null;

  const key = cacheKey(session.tenantId, session.userId);
  let version = activeCache.get(key);
  if (version === undefined) {
    const [user] = await db
      .select({ id: adminUsers.id, tokenVersion: adminUsers.tokenVersion })
      .from(adminUsers)
      .where(
        and(
          eq(adminUsers.id, session.userId),
          eq(adminUsers.tenantId, session.tenantId),
          eq(adminUsers.isActive, true),
        ),
      )
      .limit(1);
    version = user ? user.tokenVersion : null;
    activeCache.set(key, version);
  }
  /* Token de versão antiga (logout/revogação) não vale mais, mesmo dentro dos 12h/8h de validade. */
  return version !== null && (session.tokenVersion ?? 0) === version ? session : null;
}

/** Revoga TODAS as sessões do operador (incrementa a versão). Usada no logout. */
export async function revokeAdminSessions(tenantId: string, userId: string): Promise<void> {
  await db
    .update(adminUsers)
    .set({ tokenVersion: sql`${adminUsers.tokenVersion} + 1` })
    .where(and(eq(adminUsers.id, userId), eq(adminUsers.tenantId, tenantId)));
  invalidateAdminActiveCache(tenantId, userId);
}
