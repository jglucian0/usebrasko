/**
 * Confere as variáveis críticas do ambiente carregado (nomes e motivos, nunca valores).
 * Uso: npx tsx --env-file=.env.local scripts/check-env.ts
 */
import { checkCriticalEnv } from "../src/core/env/app-env";

const result = checkCriticalEnv(process.env);
console.log(`Ambiente: ${result.appEnv}`);
if (result.ok) {
  console.log("Variáveis críticas OK.");
} else {
  console.error("Problemas encontrados:");
  for (const problem of result.problems) console.error(` - ${problem}`);
  process.exit(1);
}
