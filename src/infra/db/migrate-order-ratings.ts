/**
 * Avaliação pós-entrega: orders.rating_requested_at, orders.rating e orders.rated_at. Idempotente.
 * Uso: npm run db:migrate-order-ratings
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS rating_requested_at timestamptz`;
  await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS rating integer`;
  await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS rated_at timestamptz`;
  console.log("orders: avaliação ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
