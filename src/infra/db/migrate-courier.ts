/**
 * App do entregador: tabela couriers e orders.courier_id / orders.courier_claimed_at. Idempotente.
 * Uso: npm run db:migrate-courier
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  await sql`
    CREATE TABLE IF NOT EXISTS couriers (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      name text NOT NULL,
      phone text NOT NULL,
      password_hash text NOT NULL,
      is_active boolean NOT NULL DEFAULT true,
      token_version integer NOT NULL DEFAULT 0,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS couriers_tenant_phone_uq ON couriers (tenant_id, phone)`;
  await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS courier_id uuid REFERENCES couriers(id) ON DELETE SET NULL`;
  await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS courier_claimed_at timestamptz`;
  await sql`CREATE INDEX IF NOT EXISTS orders_tenant_courier_idx ON orders (tenant_id, courier_id)`;
  await sql`ALTER TABLE couriers ADD COLUMN IF NOT EXISTS is_online boolean NOT NULL DEFAULT false`;
  await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS courier_settled_at timestamptz`;
  await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_issue text`;
  await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_issue_at timestamptz`;
  await sql`
    CREATE TABLE IF NOT EXISTS courier_push_subscriptions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      courier_id uuid NOT NULL REFERENCES couriers(id) ON DELETE CASCADE,
      endpoint text NOT NULL,
      p256dh text NOT NULL,
      auth text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS courier_push_endpoint_uq ON courier_push_subscriptions (endpoint)`;
  await sql`CREATE INDEX IF NOT EXISTS courier_push_courier_idx ON courier_push_subscriptions (courier_id)`;
  console.log("entregadores ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
