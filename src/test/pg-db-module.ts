/** Módulo `@/infra/db` de mentira que aponta para o PGlite: uso em `vi.mock("@/infra/db", ...)`. */
import { getTestDb } from "./pg-harness";

export async function makeModule() {
  const { db } = await getTestDb();
  const schema = await import("@/infra/db/schema");
  return { db, schema };
}
