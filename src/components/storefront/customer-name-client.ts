const ME_URL = "/api/auth/me";
const DEFAULT_TTL_MS = 30_000;

type Options = {
  fetcher?: (input: string, init?: RequestInit) => Promise<Response>;
  now?: () => number;
  ttlMs?: number;
};

/**
 * Cliente de `/api/auth/me` com deduplicação: chamadas simultâneas (header + tab bar) viram um só fetch
 * e o resultado vale `ttlMs`. Após login/logout, `invalidate()` força o próximo fetch a ignorar o cache HTTP.
 * Resolve `undefined` em falha (não cacheada); `null` = sem sessão.
 */
export function createCustomerNameClient({ fetcher = (i, init) => fetch(i, init), now = Date.now, ttlMs = DEFAULT_TTL_MS }: Options = {}) {
  let inflight: Promise<string | null | undefined> | null = null;
  let settled: { name: string | null; at: number } | null = null;
  let bypassHttpCache = false;

  async function load(): Promise<string | null | undefined> {
    const init: RequestInit | undefined = bypassHttpCache ? { cache: "reload" } : undefined;
    bypassHttpCache = false;
    try {
      const res = await (init ? fetcher(ME_URL, init) : fetcher(ME_URL));
      if (!res.ok) return undefined;
      const { name } = (await res.json()) as { name: string | null };
      settled = { name, at: now() };
      return name;
    } catch {
      return undefined;
    } finally {
      inflight = null;
    }
  }

  return {
    get(): Promise<string | null | undefined> {
      if (settled && now() - settled.at < ttlMs) return Promise.resolve(settled.name);
      inflight ??= load();
      return inflight;
    },
    invalidate(): void {
      settled = null;
      bypassHttpCache = true;
    },
  };
}

export const customerNameClient = createCustomerNameClient();
