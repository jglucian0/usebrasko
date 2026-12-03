/**
 * Suspensão de loja, registro das ações do operador e autenticador do operador. Idempotente. Rodar ANTES do deploy.
 * Uso: npm run db:migrate-operator-controls
 */
import { neon } from "@neondatabase/serverless";

import { operatorControlStatements } from "./operator-controls-sql";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  await sql.transaction(operatorControlStatements.map((statement) => sql(statement)));
  console.log("controles do operador ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
