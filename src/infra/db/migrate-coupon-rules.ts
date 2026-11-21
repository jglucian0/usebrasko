/**
 * Regras extras dos cupons (primeiro pedido, limite por cliente, dias e horários). Idempotente.
 * Uso: npm run db:migrate-coupon-rules
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  await sql`ALTER TABLE coupons ADD COLUMN IF NOT EXISTS first_order_only boolean NOT NULL DEFAULT false`;
  await sql`ALTER TABLE coupons ADD COLUMN IF NOT EXISTS max_uses_per_customer integer`;
  await sql`ALTER TABLE coupons ADD COLUMN IF NOT EXISTS valid_weekdays integer[]`;
  await sql`ALTER TABLE coupons ADD COLUMN IF NOT EXISTS valid_from_minute integer`;
  await sql`ALTER TABLE coupons ADD COLUMN IF NOT EXISTS valid_to_minute integer`;
  console.log("coupons: regras extras ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
