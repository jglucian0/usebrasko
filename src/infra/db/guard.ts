import { existsSync, readFileSync } from "node:fs";

import { assertSafeForDataReset } from "@/core/env/app-env";

/** Lê DATABASE_URL de .env.production.local (se existir) sem carregar o arquivo no ambiente. */
function readProductionDatabaseUrl(): string | undefined {
  const file = ".env.production.local";
  if (!existsSync(file)) return undefined;
  const line = readFileSync(file, "utf8")
    .split(/\r?\n/)
    .find((l) => l.startsWith("DATABASE_URL="));
  return line?.slice("DATABASE_URL=".length).trim().replace(/^["']|["']$/g, "") || undefined;
}

/** Chamar no topo de todo script de seed/reset: aborta o processo se o alvo for produção. */
export function assertNotProduction(): void {
  try {
    assertSafeForDataReset({
      appEnv: process.env.APP_ENV,
      databaseUrl: process.env.DATABASE_URL,
      productionDatabaseUrl: readProductionDatabaseUrl() ?? process.env.PRODUCTION_DATABASE_URL,
    });
  } catch (error) {
    console.error(`\n${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  }
}
