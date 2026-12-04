import { getCloudflareContext } from "@opennextjs/cloudflare";

/**
 * Dispara uma tarefa que não deve atrasar a resposta. No Worker ela é registrada em `ctx.waitUntil` (não é cortada
 * quando a requisição termina); em Node/testes apenas segue rodando. Falha vira aviso no log, nunca erro.
 */
export function runInBackground(task: Promise<unknown>, label: string): void {
  const safe = task.catch((error) => console.warn(`[background] ${label} falhou:`, error instanceof Error ? error.message : "erro"));
  try {
    getCloudflareContext().ctx.waitUntil(safe);
  } catch {
    // Fora do Worker não há contexto: a promessa já está em andamento.
  }
}
