/**
 * Alertas ao operador (saúde das lojas e dos agendamentos). Idempotente. Rodar ANTES do deploy.
 * Uso: npm run db:migrate-operator-alerts
 */
import { neon } from "@neondatabase/serverless";

import { operatorAlertStatements } from "./operator-alerts-sql";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  await sql.transaction(operatorAlertStatements.map((statement) => sql(statement)));
  console.log("alertas do operador ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
