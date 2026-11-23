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
  await sql`
    CREATE TABLE IF NOT EXISTS print_agents (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      token_hash text NOT NULL,
      last_seen_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS print_agents_tenant_uq ON print_agents (tenant_id)`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS print_agents_token_uq ON print_agents (token_hash)`;
  await sql`
    CREATE TABLE IF NOT EXISTS print_jobs (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      order_id uuid REFERENCES orders(id) ON DELETE SET NULL,
      kind text NOT NULL DEFAULT 'ORDER',
      reason text,
      payload text NOT NULL,
      status text NOT NULL DEFAULT 'PENDING',
      attempts integer NOT NULL DEFAULT 0,
      last_error text,
      claimed_at timestamptz,
      printed_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS print_jobs_tenant_status_idx ON print_jobs (tenant_id, status, created_at)`;
  console.log("impressão automática ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
