/**
 * Adiciona store_settings.bot_persona (jsonb, nulo = personalidade padrão da Malu). Idempotente.
 * Uso: npm run db:migrate-bot-persona
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS bot_persona jsonb`;
  console.log("store_settings.bot_persona ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
