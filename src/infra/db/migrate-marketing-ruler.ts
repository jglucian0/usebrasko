/**
 * Régua de disparos: marketing_settings.target_frequent e max_per_day. Idempotente.
 * Uso: npm run db:migrate-marketing-ruler
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  await sql`ALTER TABLE marketing_settings ADD COLUMN IF NOT EXISTS target_frequent boolean NOT NULL DEFAULT false`;
  await sql`ALTER TABLE marketing_settings ADD COLUMN IF NOT EXISTS max_per_day integer NOT NULL DEFAULT 30`;
  console.log("marketing_settings: régua ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
