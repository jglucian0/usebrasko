import { checkCriticalEnv } from "@/core/env/app-env";

/**
 * Valida as variáveis críticas na subida do servidor. Só REGISTRA o problema (nomes, nunca valores): derrubar o
 * Worker por uma variável faltando tiraria a loja do ar, e o /api/health mostra o mesmo diagnóstico.
 */
export function register() {
  const result = checkCriticalEnv(process.env);
  if (!result.ok) {
    console.error(`[env] ambiente ${result.appEnv} com problemas: ${result.problems.join("; ")}`);
  }
}
