/**
 * Adiciona store_settings.bot_knowledge (jsonb, nulo = base vazia). Idempotente.
 * Uso: npm run db:migrate-bot-knowledge
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS bot_knowledge jsonb`;
  console.log("store_settings.bot_knowledge ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
