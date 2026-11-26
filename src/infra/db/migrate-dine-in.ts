/**
 * Salão (mesas, QR de mesa e garçons). Idempotente. Rodar DEPOIS de db:migrate-courier.
 *  - delivery_type ganha DINE_IN;
 *  - tabelas waiters, dining_tables e table_sessions (no máximo UMA conta aberta por mesa);
 *  - orders.table_session_id / table_label / waiter_id / origin;
 *  - store_settings.dine_in_settings (jsonb; nulo = salão desligado).
 *
 * Uso: npm run db:migrate-dine-in
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);

  await sql`ALTER TYPE delivery_type ADD VALUE IF NOT EXISTS 'DINE_IN'`;

  await sql`
    CREATE TABLE IF NOT EXISTS waiters (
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
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS waiters_tenant_phone_uq ON waiters (tenant_id, phone)`;

  await sql`
    CREATE TABLE IF NOT EXISTS dining_tables (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      label text NOT NULL,
      seats integer NOT NULL DEFAULT 4,
      area text,
      qr_token text NOT NULL,
      is_active boolean NOT NULL DEFAULT true,
      needs_cleaning boolean NOT NULL DEFAULT false,
      call_waiter_at timestamptz,
      bill_requested_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS dining_tables_tenant_label_uq ON dining_tables (tenant_id, label)`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS dining_tables_qr_token_uq ON dining_tables (qr_token)`;

  await sql`
    CREATE TABLE IF NOT EXISTS table_sessions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      table_id uuid NOT NULL REFERENCES dining_tables(id) ON DELETE CASCADE,
      waiter_id uuid REFERENCES waiters(id) ON DELETE SET NULL,
      status text NOT NULL DEFAULT 'OPEN',
      guests integer NOT NULL DEFAULT 1,
      opened_at timestamptz NOT NULL DEFAULT now(),
      closed_at timestamptz,
      service_fee_pct integer NOT NULL DEFAULT 0,
      service_fee_applied boolean NOT NULL DEFAULT true,
      subtotal_cents integer,
      service_fee_cents integer,
      total_cents integer,
      payments jsonb,
      closed_by text,
      opened_by text NOT NULL DEFAULT 'PANEL'
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS table_sessions_tenant_status_idx ON table_sessions (tenant_id, status)`;
  await sql`CREATE INDEX IF NOT EXISTS table_sessions_tenant_closed_idx ON table_sessions (tenant_id, closed_at)`;
  await sql`
    CREATE UNIQUE INDEX IF NOT EXISTS table_sessions_one_open_uq ON table_sessions (table_id) WHERE status = 'OPEN'
  `;

  await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS table_session_id uuid REFERENCES table_sessions(id) ON DELETE SET NULL`;
  await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS table_label text`;
  await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS waiter_id uuid REFERENCES waiters(id) ON DELETE SET NULL`;
  await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS origin text`;
  await sql`CREATE INDEX IF NOT EXISTS orders_table_session_idx ON orders (table_session_id)`;
  await sql`CREATE INDEX IF NOT EXISTS orders_tenant_waiter_idx ON orders (tenant_id, waiter_id)`;

  await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS dine_in_settings jsonb`;

  console.log("salão ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
