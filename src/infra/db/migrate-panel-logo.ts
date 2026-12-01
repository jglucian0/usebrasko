/**
 * Logo do PAINEL separado do logo do cardápio: tenants.panel_logo_url (nulo = o painel usa o logo do cardápio).
 * Idempotente.
 * Uso: npm run db:migrate-panel-logo (rodar ANTES do deploy: o Drizzle lê todas as colunas de tenants).
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  await sql`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS panel_logo_url text`;
  console.log("tenants.panel_logo_url ok");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
