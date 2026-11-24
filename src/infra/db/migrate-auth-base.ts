/**
 * Base de autenticação que só existia via `db:push`: colunas de login em customers, orders.document_number e as
 * tabelas sessions, rate_limits, password_resets e whatsapp_otps. Idempotente (pode rodar em banco novo ou antigo).
 * Uso: npm run db:migrate-auth-base
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);

  await sql`ALTER TABLE customers ADD COLUMN IF NOT EXISTS phone_verified_at timestamptz`;
  await sql`ALTER TABLE customers ADD COLUMN IF NOT EXISTS email text`;
  await sql`ALTER TABLE customers ADD COLUMN IF NOT EXISTS password_hash text`;
  await sql`ALTER TABLE customers ADD COLUMN IF NOT EXISTS failed_login_attempts integer NOT NULL DEFAULT 0`;
  await sql`ALTER TABLE customers ADD COLUMN IF NOT EXISTS locked_until timestamptz`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS customers_tenant_email_uq ON customers (tenant_id, email)`;
  await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS document_number text`;

  await sql`
    CREATE TABLE IF NOT EXISTS sessions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      token_hash text NOT NULL,
      user_agent text,
      ip_address text,
      expires_at timestamptz NOT NULL,
      revoked_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS sessions_token_hash_uq ON sessions (token_hash)`;
  await sql`CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions (user_id)`;

  await sql`
    CREATE TABLE IF NOT EXISTS rate_limits (
      key text PRIMARY KEY,
      count integer NOT NULL,
      reset_at timestamptz NOT NULL
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS rate_limits_reset_idx ON rate_limits (reset_at)`;

  await sql`
    CREATE TABLE IF NOT EXISTS password_resets (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      customer_id uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      token_hash text NOT NULL,
      expires_at timestamptz NOT NULL,
      attempts integer NOT NULL DEFAULT 0,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS password_resets_customer_idx ON password_resets (customer_id, created_at)`;

  await sql`
    CREATE TABLE IF NOT EXISTS whatsapp_otps (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      phone text NOT NULL,
      code text NOT NULL,
      verified boolean NOT NULL DEFAULT false,
      expires_at timestamptz NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS whatsapp_otps_phone_idx ON whatsapp_otps (phone, created_at)`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_otps_code_uq ON whatsapp_otps (code)`;

  console.log("auth base ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
