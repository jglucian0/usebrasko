/**
 * Entrega das mensagens automáticas e última passagem da campanha. Idempotente. Rodar ANTES do deploy.
 * Uso: npm run db:migrate-marketing-delivery
 */
import { neon } from "@neondatabase/serverless";

import { marketingDeliveryStatements } from "./marketing-delivery-sql";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  await sql.transaction(marketingDeliveryStatements.map((statement) => sql(statement)));
  console.log("entrega de mensagens ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
