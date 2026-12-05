/**
 * Telemetria de consumo das APIs (/super-admin/consumo). Idempotente. Rodar ANTES do deploy.
 * Uso: npm run db:migrate-api-usage
 */
import { neon } from "@neondatabase/serverless";

import { apiUsageStatements } from "./api-usage-sql";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  await sql.transaction(apiUsageStatements.map((statement) => sql(statement)));
  console.log("telemetria de consumo ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
