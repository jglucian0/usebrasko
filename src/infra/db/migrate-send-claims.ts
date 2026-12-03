/**
 * Reservas de envio (Saipos e campanha). Idempotente; só acrescenta. Rodar ANTES do deploy.
 * Uso: npm run db:migrate-send-claims
 */
import { neon } from "@neondatabase/serverless";

import { sendClaimStatements } from "./send-claims-sql";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  await sql.transaction(sendClaimStatements.map((statement) => sql(statement)));
  console.log("reservas de envio ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
