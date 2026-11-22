import { and, eq } from "drizzle-orm";

import { db } from "@/infra/db";
import { adminUsers } from "@/infra/db/schema";
import { createTtlCache } from "@/lib/cache/ttl-cache";

import { getAdminSession, type AdminSession } from "./session";

/** Quanto tempo (no máximo) um operador desativado ainda passa pela checagem no isolate. */
const ACTIVE_TTL_MS = 30_000;
const activeCache = createTtlCache<boolean>({ ttlMs: ACTIVE_TTL_MS });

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
  let active = activeCache.get(key);
  if (active === undefined) {
    const [user] = await db
      .select({ id: adminUsers.id })
      .from(adminUsers)
      .where(
        and(
          eq(adminUsers.id, session.userId),
          eq(adminUsers.tenantId, session.tenantId),
          eq(adminUsers.isActive, true),
        ),
      )
      .limit(1);
    active = !!user;
    activeCache.set(key, active);
  }
  return active ? session : null;
}
