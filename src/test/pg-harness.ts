/**
 * Banco de teste real: PostgreSQL (PGlite, em memória, 100% local) com o schema do Drizzle aplicado via
 * `pushSchema`. NUNCA usa DATABASE_URL, então nenhum teste encosta no Neon de produção.
 *
 * Limitações conhecidas (a dizer sempre que um teste depender delas):
 *  - PGlite tem UMA conexão: requisições "simultâneas" são serializadas. Prova-se a idempotência pelo índice
 *    único / ON CONFLICT (a garantia que vale com N conexões), não a corrida entre conexões.
 *  - O driver pglite não tem `db.batch`; o shim abaixo roda as instruções em sequência dentro de uma
 *    transação (BEGIN/COMMIT) na mesma conexão, o que preserva o tudo-ou-nada do lote do Neon HTTP.
 */
import { PGlite } from "@electric-sql/pglite";
import { drizzle, type PgliteDatabase } from "drizzle-orm/pglite";
import { pushSchema } from "drizzle-kit/api";

import * as schema from "@/infra/db/schema";

export type TestDb = PgliteDatabase<typeof schema> & { batch: (statements: PromiseLike<unknown>[]) => Promise<unknown[]> };

let instance: Promise<{ db: TestDb; pg: PGlite }> | null = null;

async function create() {
  const pg = new PGlite();
  const db = drizzle(pg, { schema }) as unknown as TestDb;

  // Uma conexão só: dois lotes (BEGIN..COMMIT) não podem se misturar; um espera o outro terminar.
  let tail: Promise<unknown> = Promise.resolve();
  const exclusive = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = tail.then(fn, fn);
    tail = run.catch(() => undefined);
    return run;
  };

  // Lote transacional: se uma instrução falhar, nada do lote fica (como no driver HTTP do Neon).
  db.batch = (statements) =>
    exclusive(() =>
      (async () => {
        await pg.exec("BEGIN");
        try {
          const results: unknown[] = [];
          for (const statement of statements) results.push(await statement);
          await pg.exec("COMMIT");
          return results;
        } catch (error) {
          await pg.exec("ROLLBACK");
          throw error;
        }
      })(),
    );

  const { apply } = await pushSchema(schema as unknown as Record<string, unknown>, db as never);
  await apply();
  return { db, pg };
}

/** Uma instância por arquivo de teste (o módulo é recarregado por arquivo no Vitest). */
export function getTestDb() {
  instance ??= create();
  return instance;
}

/** Esvazia todas as tabelas entre testes (mais rápido que recriar o banco). */
export async function resetTestDb(): Promise<void> {
  const { pg } = await getTestDb();
  const { rows } = await pg.query<{ tablename: string }>("select tablename from pg_tables where schemaname = 'public'");
  if (rows.length === 0) return;
  await pg.exec(`TRUNCATE ${rows.map((r) => `"${r.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`);
}
