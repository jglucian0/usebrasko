/**
 * Trava de ambiente do keep-alive do banco: só em produção. A janela de horário (a da loja, lida de cache)
 * fica em `src/lib/cron/guard.ts`.
 */

export function isProduction(env: Readonly<Record<string, string | undefined>>): boolean {
  return env.VERCEL_ENV === "production" || env.NODE_ENV === "production";
}
