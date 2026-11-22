/**
 * Limitador em memória do isolate: rejeita rajadas SEM tocar no banco (Neon). É "melhor esforço": cada isolate do
 * Worker tem o seu contador, então não substitui o limite persistente (`checkRateLimit`), só barra o grosso do
 * tráfego automatizado antes dele.
 */
export type MemoryLimiter = {
  hit(key: string, now?: number): { allowed: boolean; retryAfterSeconds: number };
  size(): number;
};

export function createMemoryLimiter(opts: { limit: number; windowMs: number; maxKeys?: number }): MemoryLimiter {
  const maxKeys = opts.maxKeys ?? 5000;
  const entries = new Map<string, { count: number; resetAt: number }>();

  return {
    hit(key, now = Date.now()) {
      let entry = entries.get(key);
      if (!entry || entry.resetAt <= now) {
        entry = { count: 0, resetAt: now + opts.windowMs };
        entries.delete(key);
        entries.set(key, entry); // reinsere: a ordem do Map vira "mais antigo primeiro"
        /* Teto de chaves: descarta as mais antigas (as expiradas saem primeiro, por estarem na frente). */
        while (entries.size > maxKeys) entries.delete(entries.keys().next().value as string);
      }
      entry.count++;
      return {
        allowed: entry.count <= opts.limit,
        retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
      };
    },
    size: () => entries.size,
  };
}
