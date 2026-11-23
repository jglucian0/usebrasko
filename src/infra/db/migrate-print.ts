/**
 * Impressão automática de comandas: orders.printed_at / orders.print_reason e store_settings.print_settings. Idempotente.
 * Uso: npm run db:migrate-print
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS printed_at timestamptz`;
  await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS print_reason text`;
  await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS print_settings jsonb`;
  console.log("impressão automática ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
