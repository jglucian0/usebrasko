/**
 * Página de links editável pelo dono: store_settings.links_page (jsonb, nulo = links automáticos). Idempotente.
 * Uso: npm run db:migrate-links-page (rodar ANTES do deploy: o Drizzle lê todas as colunas de store_settings).
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS links_page jsonb`;
  console.log("store_settings.links_page ok");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
